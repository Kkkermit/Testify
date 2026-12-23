import { DiscordAPIError, type Guild, PermissionFlagsBits } from "discord.js";
import { Hono } from "hono";
import { auditChange } from "@api/audit";
import { type ApiBindings } from "@api/context";
import { badRequest, notFound, notInGuild } from "@api/errors";
import { requireOwner } from "@api/middleware/session";
import { configuredIn } from "@api/routes/owner";
import { parseBody, parseParams } from "@api/validate";
import { ANALYTICS } from "@config/constants";
import { botName } from "@core/brand";
import { toError } from "@core/errors";
import { logRing } from "@core/logRing";
import { shutdown } from "@core/shutdown";
import { clearLogLines, deleteLogRun } from "@database/repositories/logRepository";
import {
	botIdentity,
	controlState,
	forgetBotIdentity,
	oneGuildActivity,
	orUnavailable,
	pause,
	resume,
	sendShardlensNow,
	shardlensStatus,
} from "@lib/bot";
import { applyMusicSources, readMusicSources, readMusicSourceSetting, sourcesName } from "@lib/music";
import {
	botIdentityPatch,
	gatewayAction,
	guildIdParam,
	leaveGuildRequest,
	logRunParams,
	musicSourcesPatch,
	type OwnerGuildDetail,
	shutdownRequest,
} from "@testify/shared";

export const control = new Hono<ApiBindings>();

control.use("*", requireOwner);

control.get("/", (context) => context.json(controlState(context.get("client"))));

control.post("/gateway", async (context) => {
	const client = context.get("client");
	const { action } = await parseBody(context, gatewayAction);
	const state = action === "pause" ? pause(client) : resume(client);

	await auditChange(context, {
		action: `bot.${action}`,
		summary: action === "pause" ? "Paused the bot" : "Resumed the bot",
		after: { gateway: state.gateway },
	});

	return context.json(state);
});

/** Answers before exiting, a tick later, so the browser is told rather than dropped. */
control.post("/shutdown", async (context) => {
	const client = context.get("client");
	await parseBody(context, shutdownRequest);

	await auditChange(context, {
		action: "bot.shutdown",
		summary: "Shut the bot down from the dashboard",
		after: { gateway: "stopped" },
	});

	client.logger.warn("[CONTROL] Shutting down at the request of the dashboard. Only the host can start it again.");
	setTimeout(() => void shutdown(client, "dashboard"), 100).unref();

	return context.json({ stopping: true });
});

control.patch("/identity", async (context) => {
	const client = context.get("client");
	const patch = await parseBody(context, botIdentityPatch);

	if (!client.isReady()) throw badRequest(`${botName()} is still connecting. Try again in a moment.`);

	try {
		if (patch.username !== undefined) await client.user.setUsername(patch.username);
		if (patch.avatar !== undefined) await client.user.setAvatar(patch.avatar);
	} catch (error) {
		// Discord rate-limits username changes hard, and its reason is the useful part; anything else is a bug.
		if (error instanceof DiscordAPIError) throw badRequest(error.message);
		throw error;
	}

	// The cached profile lives for an hour, and is stale as soon as the bot's identity changes.
	forgetBotIdentity();

	await auditChange(context, {
		action: "bot.identity",
		summary: patch.username === undefined ? "Changed the bot's avatar" : `Renamed the bot to ${patch.username}`,
		after: { username: patch.username ?? null, avatar: patch.avatar === undefined ? null : "changed" },
	});

	const identity = await botIdentity(client);
	if (identity === null) throw badRequest(`${botName()} is still connecting. Try again in a moment.`);
	return context.json(identity);
});

/** A run still going is emptied and goes on; a past one is gone, lines and all. */
control.delete("/logs/:runId", async (context) => {
	const { runId } = parseParams(context, logRunParams);

	if (runId === logRing.run.id) {
		logRing.clear();
		await clearLogLines(runId);
	} else if (!(await deleteLogRun(runId))) {
		throw notFound("log_run_not_found", "There are no logs for that run.");
	}

	await auditChange(context, {
		action: "logs.delete",
		summary: runId === logRing.run.id ? "Cleared the logs of the run going now" : "Deleted the logs of a past run",
		after: { run: runId },
	});

	return context.body(null, 204);
});

control.get("/music", async (context) => context.json(await readMusicSourceSetting()));

control.put("/music", async (context) => {
	const { sources } = await parseBody(context, musicSourcesPatch);
	const before = await readMusicSources();
	const setting = await applyMusicSources(sources, context.get("session")?.userId ?? null);

	await auditChange(context, {
		action: "bot.musicSources",
		summary: `Set the music sources to ${sourcesName(sources)}`,
		before: { sources: before },
		after: { sources },
	});

	return context.json(setting);
});

control.get("/shardlens", (context) => context.json(shardlensStatus(context.get("client"))));

control.post("/shardlens/send", async (context) => {
	const flushed = await sendShardlensNow(context.get("client"));
	if (flushed === null) throw notFound("shardlens_off", "Shardlens is off, so there is nothing to send.");

	await auditChange(context, {
		action: "bot.shardlensSend",
		summary: "Sent the queued analytics to Shardlens",
		after: { sent: flushed.sent, problem: flushed.problem },
	});

	return context.json(flushed);
});

control.get("/guilds/:guildId", async (context) => {
	const client = context.get("client");
	const { guildId } = parseParams(context, guildIdParam);
	const guild = client.guilds.cache.get(guildId);

	if (guild === undefined) throw notInGuild();

	const [configured, activity] = await Promise.all([
		configuredIn(guild.id),
		orUnavailable(oneGuildActivity(client, guild.id, ANALYTICS.defaultWindowDays)),
	]);

	const me = guild.members.me;
	const body: OwnerGuildDetail = {
		id: guild.id,
		name: guild.name,
		iconUrl: guild.iconURL({ size: 128 }),
		memberCount: guild.memberCount,
		channelCount: guild.channels.cache.size,
		roleCount: guild.roles.cache.size,
		joinedAt: guild.joinedAt.toISOString(),
		createdAt: guild.createdAt.toISOString(),
		ownerId: guild.ownerId,
		nickname: me?.nickname ?? null,
		highestRole: me?.roles.highest.name ?? null,
		missingPermissions: missingIn(guild),
		configured,
		usage: activity.value?.commands ?? null,
		dashboardViews: activity.value?.dashboard ?? null,
		analytics: activity.problem,
	};

	return context.json(body);
});

/** The server compares the typed name itself, and what the audit record says is read before the bot is gone. */
control.post("/guilds/:guildId/leave", async (context) => {
	const client = context.get("client");
	const { guildId } = parseParams(context, guildIdParam);
	const { confirm } = await parseBody(context, leaveGuildRequest);
	const guild = client.guilds.cache.get(guildId);

	if (guild === undefined) throw notInGuild();
	if (confirm !== guild.name) throw badRequest("That is not the server's name, so nothing was changed.");

	const before = { guildId: guild.id, name: guild.name, memberCount: guild.memberCount };

	try {
		await guild.leave();
	} catch (error) {
		client.logger.error({ err: toError(error), guildId }, "[CONTROL_ERROR] Could not leave the server");
		throw badRequest("Discord refused to remove the bot from that server. Try again in a moment.");
	}

	await auditChange(context, { action: "bot.leaveGuild", summary: `Left ${before.name}`, before });

	return context.json({ left: before.guildId });
});

const WATCHED = [
	[PermissionFlagsBits.ManageRoles, "Manage Roles"],
	[PermissionFlagsBits.ManageMessages, "Manage Messages"],
	[PermissionFlagsBits.ViewAuditLog, "View Audit Log"],
	[PermissionFlagsBits.ManageChannels, "Manage Channels"],
	[PermissionFlagsBits.ChangeNickname, "Change Nickname"],
] as const;

function missingIn(guild: Guild): string[] {
	const me = guild.members.me;
	if (me === null) return [];

	return WATCHED.filter(([flag]) => !me.permissions.has(flag)).map(([, name]) => name);
}
