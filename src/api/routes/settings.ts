import { DiscordAPIError, type GuildMember, PermissionFlagsBits } from "discord.js";
import { type Context, Hono } from "hono";
import { auditChange, auditSettings } from "@api/audit";
import { type ApiBindings, guildIdOf, guildOf } from "@api/context";
import { badRequest, notInGuild } from "@api/errors";
import { requireGrantable, requirePermission } from "@api/middleware/reach";
import { requireGuild } from "@api/middleware/session";
import { parseBody } from "@api/validate";
import { instanceConfig } from "@config/instance";
import { botName } from "@core/brand";
import { toError } from "@core/errors";
import { disableAntiLink, setAntiLink } from "@database/repositories/antiLinkRepository";
import { setAutoRoles } from "@database/repositories/autoRoleRepository";
import { disableCounting, resetCount, setCounting } from "@database/repositories/countingRepository";
import { setPrefix, setPrefixEnabled } from "@database/repositories/prefixRepository";
import { setVoiceCounter } from "@database/repositories/voiceCounterRepository";
import { requireSendable } from "@lib/discord";
import { offerProblem } from "@lib/roles";
import { readServerSettings, syncVoiceCounters } from "@lib/settings";
import {
	type AntiLinkPatch,
	antiLinkPatch,
	type AutoRolePut,
	autoRolePut,
	type CountingPatch,
	countingPatch,
	type GuildNickname,
	nicknamePatch,
	type PrefixPatch,
	prefixPatch,
	type RestorableAction,
	type ServerSettings,
	voiceStatsPatch,
} from "@testify/shared";

type ApiContext = Context<ApiBindings>;

export const settings = new Hono<ApiBindings>();

settings.use("*", requireGuild);

settings.get("/", async (context) => context.json(await readServerSettings(guildIdOf(context))));

settings.get("/nickname", (context) => {
	const me = guildOf(context).members.me;

	const body: GuildNickname = {
		nickname: me?.nickname ?? null,
		canChange: me?.permissions.has(PermissionFlagsBits.ChangeNickname) ?? false,
	};

	return context.json(body);
});

settings.patch("/nickname", requirePermission(PermissionFlagsBits.ManageNicknames), async (context) => {
	const guild = guildOf(context);
	const { nickname } = await parseBody(context, nicknamePatch);
	const me = guild.members.me;

	if (me === null) throw notInGuild();

	// Surfaced rather than left to fail at Discord, so the message names the permission to grant.
	if (!me.permissions.has(PermissionFlagsBits.ChangeNickname)) {
		throw badRequest(`${botName()} needs the Change Nickname permission in this server.`);
	}

	// discord.js patches a copy and leaves `members.me` as it was until Discord's update arrives, so the copy is the answer.
	let renamed: GuildMember;
	try {
		renamed = await me.setNickname(nickname);
	} catch (error) {
		// Discord's own refusal names what to change; any other failure is a bug, and its words are not for the page.
		if (error instanceof DiscordAPIError) throw badRequest(error.message);
		throw error;
	}

	await auditChange(context, {
		action: "settings.nickname",
		summary: nickname === null ? "Cleared the bot's nickname" : `Renamed the bot to ${nickname}`,
		after: { nickname },
	});

	const body: GuildNickname = { nickname: renamed.nickname, canChange: true };
	return context.json(body);
});

settings.patch("/prefix", async (context) => {
	const guildId = guildIdOf(context);
	const patch = await parseBody(context, prefixPatch);
	const before = await readServerSettings(guildId);

	if (patch.prefix !== undefined) await setPrefix(guildId, patch.prefix);
	if (patch.enabled !== undefined) await setPrefixEnabled(guildId, patch.enabled);

	return answer(context, guildId, before, "settings.prefix", summarisePrefix(patch));
});

settings.patch("/anti-link", async (context) => {
	const guildId = guildIdOf(context);
	const patch = await parseBody(context, antiLinkPatch);
	const before = await readServerSettings(guildId);

	if (patch.enabled === undefined && !before.antiLink.enabled) {
		throw badRequest("Turn link removal on before choosing who may still post links.");
	}

	if (patch.enabled === false) {
		await disableAntiLink(guildId);
	} else {
		await setAntiLink(guildId, patch.bypassPermission ?? before.antiLink.bypassPermission);
	}

	return answer(context, guildId, before, "settings.anti-link", summariseAntiLink(patch));
});

settings.put("/auto-roles", requirePermission(PermissionFlagsBits.ManageRoles), async (context) => {
	const guildId = guildIdOf(context);
	const body: AutoRolePut = await parseBody(context, autoRolePut);
	// Everybody who joins is given these, so nothing that moderates, as a role menu refuses.
	requireGrantable(context, body.roleIds, offerProblem);
	const before = await readServerSettings(guildId);

	await setAutoRoles(guildId, body.roleIds);

	return answer(
		context,
		guildId,
		before,
		"settings.auto-roles",
		`Now giving ${count(body.roleIds.length, "role")} on join`,
	);
});

settings.patch("/counting", async (context) => {
	const guildId = guildIdOf(context);
	const patch = await parseBody(context, countingPatch);
	const before = await readServerSettings(guildId);

	if (patch.enabled === false) {
		await disableCounting(guildId);
	} else {
		const channelId = patch.channelId ?? before.counting.channelId;

		// The stored record requires a channel, and counting with nowhere to count is not a configuration.
		if (channelId === null) throw badRequest("Choose a channel for counting before turning it on.");
		if (channelId !== before.counting.channelId) await requireSendable(guildOf(context), channelId);

		await setCounting(guildId, channelId, patch.maxCount ?? before.counting.maxCount);
		if (patch.reset === true) await resetCount(guildId);
	}

	return answer(context, guildId, before, "settings.counting", summariseCounting(patch));
});

settings.patch("/voice-stats", async (context) => {
	const guildId = guildIdOf(context);
	const patch = await parseBody(context, voiceStatsPatch);
	const before = await readServerSettings(guildId);

	for (const channelId of [patch.memberChannelId, patch.botChannelId]) {
		if (typeof channelId === "string" && guildOf(context).channels.cache.get(channelId)?.isVoiceBased() !== true) {
			throw badRequest("Pick a voice channel for that.");
		}
	}

	const next = { ...before.voiceStats, ...patch };
	if (next.memberChannelId !== null && next.memberChannelId === next.botChannelId) {
		throw badRequest("That channel already shows the other count.");
	}

	// An absent key means "leave it", so only the keys that were sent reach `$set`.
	await setVoiceCounter(guildId, {
		...(patch.memberChannelId === undefined ? {} : { memberChannelId: patch.memberChannelId }),
		...(patch.botChannelId === undefined ? {} : { botChannelId: patch.botChannelId }),
	});

	const client = context.get("client");
	// Discord can hold a rename for ten minutes, which the answer should not wait for.
	void syncVoiceCounters(client, guildOf(context)).catch((error: unknown) => {
		client.logger.warn(
			{ err: toError(error), guildId },
			"[MEMBER_COUNT] Could not bring the counter channels up to date.",
		);
	});

	return answer(context, guildId, before, "settings.voice-stats", "Changed the voice stat channels");
});

async function answer(
	context: ApiContext,
	guildId: string,
	before: ServerSettings,
	action: RestorableAction,
	summary: string,
): Promise<Response> {
	const after = await readServerSettings(guildId);
	await auditSettings(context, { action, summary, before, after });

	return context.json(after);
}

function count(value: number, noun: string): string {
	return `${String(value)} ${noun}${value === 1 ? "" : "s"}`;
}

function summarisePrefix(patch: PrefixPatch): string {
	const parts: string[] = [];

	if (patch.enabled !== undefined)
		parts.push(patch.enabled ? "Turned prefix commands on" : "Turned prefix commands off");
	if (patch.prefix !== undefined) parts.push(`Changed the prefix to ${patch.prefix}`);

	return parts.length === 0
		? `Changed the prefix settings (default is ${instanceConfig().defaultPrefix})`
		: parts.join(", ");
}

function summariseAntiLink(patch: AntiLinkPatch): string {
	if (patch.enabled === false) return "Turned link filtering off";

	const parts = patch.enabled === true ? ["Turned link filtering on"] : [];
	if (patch.bypassPermission !== undefined) parts.push(`Only ${patch.bypassPermission} may post links`);

	return parts.join(", ");
}

function summariseCounting(patch: CountingPatch): string {
	const parts: string[] = [];

	if (patch.enabled !== undefined) parts.push(patch.enabled ? "Turned counting on" : "Turned counting off");
	if (patch.channelId !== undefined) parts.push("Moved the counting channel");
	if (patch.maxCount !== undefined) parts.push(`Counting up to ${String(patch.maxCount)}`);
	if (patch.reset === true) parts.push("Reset the count");

	return parts.length === 0 ? "Changed the counting settings" : parts.join(", ");
}
