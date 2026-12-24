import {
	type AnyThreadChannel,
	ChannelType,
	type Collection,
	type Guild,
	type Message,
	type NewsChannel,
	PermissionFlagsBits,
	SnowflakeUtil,
	type TextChannel,
} from "discord.js";
import { HOUR_MS } from "@config/constants";
import { UserFacingError } from "@core/errors";
import {
	getHoneypot,
	saveHoneypot,
	setHoneypotWarning,
	type StoredHoneypot,
} from "@database/repositories/honeypotRepository";
import { requirePostable } from "@lib/discord/channels.util";
import { honeypotWarning } from "@lib/honeypot/honeypotMessages.util";
import { otherFeatureIn, readHoneypotOverview } from "@lib/honeypot/honeypotOverview.util";
import { mayPostInTrap, normaliseHoneypot, saysDeleted } from "@lib/honeypot/honeypotSettings.util";
import { inOrder } from "@lib/infra/inOrder.util";
import {
	DEFAULT_HONEYPOT,
	HONEYPOT_LIMITS,
	type HoneypotExempt,
	type HoneypotOverview,
	type HoneypotPatch,
	type HoneypotSettings,
} from "@testify/shared";

/** Setting a server's trap up: which channels may be one, and keeping exactly one warning in it. */

type TrapChannel = TextChannel | NewsChannel;

const PAGE = 100;

/** Enough of the newest messages to tell a channel people talk in from a quiet one, in a few requests. */
const PAGES = 5;
const MOST_THREADS = 10;

/** Discord names no more members than this in one request, and far fewer already make a channel busy. */
const MOST_ASKED_ABOUT = 100;

const MADE_FOR_IT = "Pick a channel made only for the trap.";

function requireTrapChannel(guild: Guild, channelId: string): TrapChannel {
	const channel = guild.channels.cache.get(channelId);
	if (channel === undefined) throw new UserFacingError("The trap channel has been deleted. Pick another one first.");
	if (channel.type !== ChannelType.GuildText && channel.type !== ChannelType.GuildAnnouncement) {
		throw new UserFacingError(`${channel} is not a text or announcement channel. ${MADE_FOR_IT}`);
	}
	// Without the history, a busy channel would read as an empty one.
	requirePostable(channel, "en", [PermissionFlagsBits.ReadMessageHistory]);
	return channel;
}

/** The channels Discord itself points members or staff at. */
function discordsUseOf(guild: Guild, channelId: string): string | null {
	if (channelId === guild.rulesChannelId) return "rules channel";
	if (channelId === guild.systemChannelId) return "system messages channel";
	if (channelId === guild.publicUpdatesChannelId) return "community updates channel";
	if (channelId === guild.safetyAlertsChannelId) return "safety alerts channel";
	return null;
}

async function addPosters(place: TrapChannel | AnyThreadChannel, since: number, authors: Set<string>): Promise<void> {
	let before: string | undefined;

	for (let page = 0; page < PAGES; page += 1) {
		const found: Collection<string, Message<true>> = await place.messages.fetch({
			limit: PAGE,
			cache: false,
			...(before === undefined ? {} : { before }),
		});
		const recent = found.filter((message) => message.createdTimestamp >= since);
		for (const message of recent.values()) {
			if (!message.author.bot && !message.system && message.webhookId === null) authors.add(message.author.id);
		}
		if (recent.size < PAGE) break;
		before = found.lastKey();
	}
}

/** Its threads count, because the trap catches whoever posts in one. */
async function peopleTalkingIn(channel: TrapChannel, exempt: HoneypotExempt): Promise<number> {
	const since = Date.now() - HONEYPOT_LIMITS.busyHours * HOUR_MS;
	const threads = channel.threads.cache.filter(
		({ lastMessageId }) => lastMessageId !== null && SnowflakeUtil.timestampFrom(lastMessageId) >= since,
	);

	const authors = new Set<string>();
	for (const place of [channel, ...threads.first(MOST_THREADS)]) await addPosters(place, since, authors);
	if (authors.size < HONEYPOT_LIMITS.busyPosters) return authors.size;

	const members = await channel.guild.members.fetch({ user: [...authors].slice(0, MOST_ASKED_ABOUT) });
	return members.filter((member) => !mayPostInTrap(member, exempt)).size;
}

/** Everybody who posts in the trap is removed, so a channel anybody uses is refused, with what it is used for. */
async function refuseUsedChannel(channel: TrapChannel, exempt: HoneypotExempt): Promise<void> {
	const { guild } = channel;

	const use = discordsUseOf(guild, channel.id);
	if (use !== null) throw new UserFacingError(`${channel} is this server's ${use}. ${MADE_FOR_IT}`);

	const feature = await otherFeatureIn(guild, channel.id);
	if (feature !== null) {
		throw new UserFacingError(`${feature.label} already uses ${channel}. ${MADE_FOR_IT}`);
	}

	const people = await peopleTalkingIn(channel, exempt);
	if (people >= HONEYPOT_LIMITS.busyPosters) {
		throw new UserFacingError(
			`${String(people)} members posted in ${channel} in the last ${String(HONEYPOT_LIMITS.busyHours)} hours, and each of them would be removed the next time they did. ${MADE_FOR_IT}`,
		);
	}
}

type Warning = Pick<StoredHoneypot, "warningChannelId" | "warningMessageId">;

const NO_WARNING: Warning = { warningChannelId: null, warningMessageId: null };

async function postWarning(channel: TrapChannel, message: string): Promise<Warning> {
	const posted = await channel.send(honeypotWarning(message));
	return { warningChannelId: channel.id, warningMessageId: posted.id };
}

/** Edits the warning already there, or posts one when there is none left to edit. */
async function putWarning(channel: TrapChannel, standing: Warning, message: string): Promise<Warning> {
	if (standing.warningChannelId === channel.id && standing.warningMessageId !== null) {
		try {
			await channel.messages.edit(standing.warningMessageId, honeypotWarning(message));
			return standing;
		} catch (error) {
			if (!saysDeleted(error)) throw error;
		}
	}
	return postWarning(channel, message);
}

/** A warning that cannot be deleted is left: the save it follows has gone through, and it warns of nothing now. */
async function takeDown(guild: Guild, { warningChannelId, warningMessageId }: Warning): Promise<void> {
	if (warningChannelId === null || warningMessageId === null) return;
	const channel = guild.channels.cache.get(warningChannelId);
	if (channel?.isTextBased() === true) await channel.messages.delete(warningMessageId).catch(() => undefined);
}

function warningOf(stored: StoredHoneypot | null): Warning {
	return {
		warningChannelId: stored?.warningChannelId ?? null,
		warningMessageId: stored?.warningMessageId ?? null,
	};
}

const sameWarning = (one: Warning, other: Warning): boolean => one.warningMessageId === other.warningMessageId;

/** One change at a time in each server, so two presses at once cannot post two warnings. */
const oneAtATime = <T>(guild: Guild, work: () => Promise<T>): Promise<T> => inOrder(`honeypot:${guild.id}`, work);

export async function applyHoneypot(
	guild: Guild,
	patch: HoneypotPatch,
	updatedBy: string | null,
): Promise<HoneypotOverview> {
	return oneAtATime(guild, async () => {
		const stored = await getHoneypot(guild.id);
		const current = normaliseHoneypot(stored);
		const next: HoneypotSettings = {
			enabled: patch.enabled ?? current.enabled,
			channelId: patch.channelId === undefined ? current.channelId : patch.channelId,
			exemptPermission: patch.exemptPermission ?? current.exemptPermission,
			cleanupHours: patch.cleanupHours ?? current.cleanupHours,
			message: patch.message === "" ? DEFAULT_HONEYPOT.message : (patch.message ?? current.message),
		};

		if (next.channelId === null) {
			if (patch.enabled === true) throw new UserFacingError("Pick a trap channel before turning the honeypot on.");
			next.enabled = false;
		}

		const turnedOn = next.enabled && !current.enabled;
		const moved = next.channelId !== current.channelId;
		const reworded = next.message !== current.message;

		if (turnedOn && guild.members.me?.permissions.has(PermissionFlagsBits.BanMembers) !== true) {
			throw new UserFacingError("I need the Ban Members permission before the honeypot can remove anybody.");
		}
		const channel =
			next.channelId !== null && (turnedOn || moved || (next.enabled && reworded))
				? requireTrapChannel(guild, next.channelId)
				: null;
		if (channel !== null && (turnedOn || moved)) await refuseUsedChannel(channel, next.exemptPermission);

		const before = warningOf(stored);
		const after = !next.enabled
			? NO_WARNING
			: channel === null
				? before
				: await putWarning(channel, before, next.message);
		try {
			await saveHoneypot(guild.id, { ...next, ...after }, updatedBy);
		} catch (error) {
			if (!sameWarning(before, after)) await takeDown(guild, after);
			throw error;
		}
		if (!sameWarning(before, after)) await takeDown(guild, before);

		return readHoneypotOverview(guild);
	});
}

export async function repostHoneypotWarning(guild: Guild): Promise<HoneypotOverview> {
	return oneAtATime(guild, async () => {
		const stored = await getHoneypot(guild.id);
		const { enabled, channelId, message } = normaliseHoneypot(stored);
		if (!enabled || channelId === null) {
			throw new UserFacingError("The honeypot is off, so there is no warning to post. Turn it on first.");
		}

		const posted = await postWarning(requireTrapChannel(guild, channelId), message);
		try {
			await setHoneypotWarning(guild.id, posted);
		} catch (error) {
			await takeDown(guild, posted);
			throw error;
		}
		await takeDown(guild, warningOf(stored));

		return readHoneypotOverview(guild);
	});
}
