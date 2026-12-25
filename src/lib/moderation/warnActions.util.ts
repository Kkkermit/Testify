import { type APIEmbedField, type EmbedBuilder, type Guild, type GuildMember, type User } from "discord.js";
import { MINUTE_MS } from "@config/constants";
import { theme } from "@config/theme";
import { type WarnEntry, type WarnLadderRecord } from "@database/models/moderation.schema";
import {
	deactivateSoftban,
	getWarnLadder,
	listGuildWarnings,
	recordWarning,
	saveWarnLadder,
	setWarningCase,
	setWarningStep,
} from "@database/repositories/moderationRepository";
import { appealFields } from "@lib/appeals/appealLink.util";
import { embed } from "@lib/discord/embeds.util";
import { personText } from "@lib/discord/people.util";
import { escapeMarkdown, formatDurationLong } from "@lib/format/format.util";
import { banInOrder, giveBan } from "@lib/moderation/bans.util";
import { recordCase } from "@lib/moderation/caseActions.util";
import { auditReason, dmEmbed, notifyTarget } from "@lib/moderation/moderationActions.util";
import {
	countsSince,
	expiryOf,
	type GuildWarning,
	type GuildWarningsPage,
	type MemberWarning,
	stepFor,
	storedStep,
	stepValue,
	WARN_LIMITS,
	type WarnExpiry,
	type WarnLadder,
	type WarnOutcome,
	type WarnProblem,
	type WarnStep,
	warningExpired,
	warningMatches,
	warnStep,
} from "@testify/shared";

/** Issuing a warning and carrying out the step it lands on, for `/warn`, the dashboard and the link filter alike. */

/** A step stored by an older build, or edited by hand, is dropped rather than trusted. */
export function ladderOf(record: Pick<WarnLadderRecord, "steps" | "expireAfterDays"> | null): WarnLadder {
	const steps = (record?.steps ?? []).flatMap((stored) => {
		const parsed = warnStep.safeParse(
			stored.minutes === undefined || stored.minutes === null ? { action: stored.action } : stored,
		);
		return parsed.success ? [parsed.data] : [];
	});

	return { steps: steps.slice(0, WARN_LIMITS.maxSteps), expireAfterDays: expiryOf(record?.expireAfterDays) };
}

export async function readWarnLadder(guildId: string): Promise<WarnLadder> {
	return ladderOf(await getWarnLadder(guildId));
}

/** Leaving `expireAfterDays` undefined keeps the window already stored. */
export async function writeWarnLadder(
	guildId: string,
	steps: WarnStep[],
	userId: string,
	expireAfterDays?: WarnExpiry | null,
): Promise<WarnLadder> {
	return ladderOf(await saveWarnLadder(guildId, steps.slice(0, WARN_LIMITS.maxSteps), userId, expireAfterDays));
}

export function expiryLabel(expireAfterDays: WarnExpiry | null): string {
	return expireAfterDays === null
		? "Warnings count for ever"
		: `Warnings stop counting after ${String(expireAfterDays)} days`;
}

export function stepLabel(step: WarnStep): string {
	switch (step.action) {
		case "warn":
			return "Warning only";
		case "timeout":
			return `Time out for ${formatDurationLong(step.minutes * MINUTE_MS)}`;
		case "kick":
			return "Kick";
		case "ban":
			return "Ban";
	}
}

/** What a stored warning did, in the words `/warn list` and `/warn info` show. */
export function warningActionText(entry: Pick<WarnEntry, "step" | "stepProblem">): string {
	const { step, stepProblem } = storedStep(entry.step, entry.stepProblem);
	if (step === null) return "Warning only";

	return stepProblem === null ? stepLabel(step) : `${stepLabel(step)} (not carried out)`;
}

function isPunishment(step: WarnStep | null): step is Exclude<WarnStep, { action: "warn" }> {
	return step !== null && step.action !== "warn";
}

/** What stands in the way of a step, which is known before anybody is told that it is coming. */
function stepBlock(member: GuildMember | null, step: WarnStep | null): WarnProblem | null {
	if (!isPunishment(step)) return null;
	if (member === null) return step.action === "ban" ? null : "left";

	const reachable = { ban: member.bannable, kick: member.kickable, timeout: member.moderatable }[step.action];
	if (!reachable) return "outranked";
	if (step.action !== "timeout") return null;

	// Discord would let a shorter timeout cut a longer one short.
	const until = member.communicationDisabledUntilTimestamp ?? 0;
	return until >= Date.now() + step.minutes * MINUTE_MS ? "longer" : null;
}

/** Why the step could not be carried out, or null when it was, or when there was nothing to do. */
export async function applyWarnStep(
	guild: Guild,
	user: User,
	member: GuildMember | null,
	step: WarnStep | null,
	reason: string,
): Promise<WarnProblem | null> {
	const block = stepBlock(member, step);
	if (block !== null || !isPunishment(step)) return block;

	try {
		if (step.action === "ban") {
			await banInOrder(guild.id, user.id, async () => {
				await giveBan(guild, user.id, reason);
				await deactivateSoftban(guild.id, user.id);
			});
		} else if (step.action === "kick") {
			await member?.kick(auditReason(reason));
		} else {
			await member?.timeout(step.minutes * MINUTE_MS, auditReason(reason));
		}
		return null;
	} catch {
		return "refused";
	}
}

const PERMISSION: Record<Exclude<WarnStep["action"], "warn">, string> = {
	timeout: "Moderate Members",
	kick: "Kick Members",
	ban: "Ban Members",
};

/** The bot's own English for a step that could not be carried out. */
export function warnProblemText(problem: WarnProblem, step: WarnStep): string {
	if (step.action === "warn") return "";

	switch (problem) {
		case "left":
			return "they are no longer in the server.";
		case "outranked":
			return `their highest role is not below mine, or I lack ${PERMISSION[step.action]}.`;
		case "longer":
			return "they are already timed out for longer.";
		case "refused":
			return `Discord refused it. Check that I have ${PERMISSION[step.action]}.`;
	}
}

interface Issued {
	entry: WarnEntry;
	outcome: WarnOutcome;
	notified: boolean;
}

function consequenceLine(outcome: WarnOutcome): string {
	if (outcome.step === null) return "No punishment is set for warnings here. `/warn punishments` sets them up.";
	if (outcome.problem !== null) {
		return `${stepLabel(outcome.step)} was due, but ${warnProblemText(outcome.problem, outcome.step)}`;
	}

	return outcome.step.action === "warn" ? "Warning only." : `${stepLabel(outcome.step)}: done.`;
}

/** What `/warn create` and the Warn action answer with, so the two cannot describe one warning differently. */
export function warnedEmbed(target: User, reason: string, { entry, outcome, notified }: Issued): EmbedBuilder {
	return embed({
		category: "moderation",
		title: `${theme.emoji.warning} Member warned`,
		fields: [
			{ name: "User", value: personText(target), inline: true },
			{ name: "Warning ID", value: `\`${entry.warnId}\``, inline: true },
			{ name: "Notified", value: notified ? "Yes" : "No", inline: true },
			{ name: "Reason", value: reason },
			{ name: `Warning ${String(outcome.count)}`, value: consequenceLine(outcome) },
		],
		...(typeof entry.caseNumber === "number" ? { footer: `Case ${String(entry.caseNumber)}` } : {}),
	});
}

export async function issueWarning(options: {
	guild: Guild;
	user: User;
	member: GuildMember | null;
	moderator: { id: string; tag: string };
	reason: string;
	/** For the link filter, which says so in the channel, and messages somebody only about a punishment. */
	quietly?: boolean;
}): Promise<Issued> {
	const { guild, user, member, moderator, reason } = options;

	// The count comes from the write that records the warning, so two warnings at once take two steps.
	const ladder = await readWarnLadder(guild.id);
	const { entry, count } = await recordWarning(
		guild.id,
		user.id,
		user.username,
		moderator,
		reason,
		countsSince(ladder.expireAfterDays),
	);
	const byModerator = { id: moderator.id, name: moderator.tag };
	const recorded = await recordCase(guild, { action: "warn", user, moderator: byModerator, reason });
	if (recorded !== null && recorded.number !== null) {
		await setWarningCase(guild.id, user.id, entry.warnId, recorded.number);
		entry.caseNumber = recorded.number;
	}
	const step = stepFor(ladder.steps, count);
	const punished = isPunishment(step) && stepBlock(member, step) === null;
	const note = (consequence: APIEmbedField[]): EmbedBuilder =>
		dmEmbed({
			action: `warned in ${escapeMarkdown(guild.name)}`,
			emoji: theme.emoji.warning,
			guild,
			by: moderator.tag,
			reason,
			extra: [
				{ name: "Warning ID", value: `\`${entry.warnId}\``, inline: true },
				{
					name:
						ladder.expireAfterDays === null
							? "Warnings so far"
							: `Warnings in the last ${String(ladder.expireAfterDays)} days`,
					value: String(count),
					inline: true,
				},
				...consequence,
			],
		});
	const consequence = punished
		? [
				{ name: "Consequence", value: stepLabel(step), inline: true },
				...(step.action === "ban" ? await appealFields(guild) : []),
			]
		: [];

	// Sent before the step, because a member who has been kicked or banned can no longer be reached.
	const sent = options.quietly === true && !punished ? null : await notifyTarget(user, note(consequence));

	const problem = await applyWarnStep(
		guild,
		user,
		member,
		step,
		`${moderator.tag}: ${reason} (warning ${String(count)})`,
	);
	if (punished && problem !== null) await sent?.edit({ embeds: [note([])] }).catch(() => undefined);

	if (isPunishment(step) && problem === null) {
		await recordCase(guild, {
			action: step.action,
			user,
			moderator: byModerator,
			reason: `Warning ${String(count)}: ${reason}`,
			durationMs: step.action === "timeout" ? step.minutes * MINUTE_MS : null,
		});
	}

	// A plain warning with no punishments set has nothing to record, and reads back as plain without it.
	if (step !== null) {
		await setWarningStep(guild.id, user.id, entry.warnId, stepValue(step), problem);
		entry.step = stepValue(step);
		entry.stepProblem = problem;
	}

	return { entry, outcome: { count, step, problem }, notified: sent !== null };
}

/** Every warning in a server, newest first, flattened out of the per-member records they are stored in. */
export async function readGuildWarnings(
	guildId: string,
	page: number,
	options: { perPage?: number; query?: string } = {},
): Promise<GuildWarningsPage> {
	const [records, { expireAfterDays }] = await Promise.all([listGuildWarnings(guildId), readWarnLadder(guildId)]);
	const query = options.query?.trim() ?? "";
	const all = records
		.filter((record) => query === "" || warningMatches({ userId: record.userId, username: record.userTag }, query))
		.flatMap((record) =>
			record.warnings.map((warning) => toGuildWarning(record.userId, record.userTag, warning, expireAfterDays)),
		)
		.sort((a, b) => b.at.localeCompare(a.at));

	const perPage = options.perPage ?? WARN_LIMITS.perPage;
	const pages = Math.max(1, Math.ceil(all.length / perPage));
	const current = Math.min(page, pages);

	return {
		items: all.slice((current - 1) * perPage, current * perPage),
		total: all.length,
		page: current,
		perPage,
	};
}

export function memberWarningOf(
	warning: Pick<
		WarnEntry,
		"warnId" | "reason" | "executorId" | "executorTag" | "timestamp" | "step" | "stepProblem"
	> & {
		edits?: unknown[];
	},
	expireAfterDays: WarnExpiry | null,
): MemberWarning {
	return {
		id: warning.warnId,
		reason: warning.reason,
		byId: warning.executorId,
		byTag: warning.executorTag,
		at: new Date(warning.timestamp).toISOString(),
		edited: (warning.edits ?? []).length > 0,
		...storedStep(warning.step, warning.stepProblem),
		expired: warningExpired(warning.timestamp, expireAfterDays),
	};
}

export function toGuildWarning(
	userId: string,
	username: string,
	warning: WarnEntry,
	expireAfterDays: WarnExpiry | null,
): GuildWarning {
	return { ...memberWarningOf(warning, expireAfterDays), userId, username };
}
