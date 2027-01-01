import { Hono } from "hono";
import { auditChange } from "@api/audit";
import { type ApiBindings, sessionOf } from "@api/context";
import { ApiProblem, notFound } from "@api/errors";
import { requireOwner } from "@api/middleware/session";
import { parseBody, parseParams, parseQuery } from "@api/validate";
import { DAY_MS } from "@config/constants";
import { activityPage, activitySummary, type StoredActivity } from "@database/repositories/activityRepository";
import { getActivitySettings, saveActivitySettings } from "@database/repositories/botSettingsRepository";
import { directMessagePage, findDirectMessageById } from "@database/repositories/profileRepository";
import { replyToDirectMessage } from "@lib/bot";
import {
	ACTIVITY_LIMITS,
	type ActivityEntry,
	activityQuery,
	activitySettingsPatch,
	type ActivitySummary,
	DIRECT_MESSAGE_LIMITS,
	type DirectMessagePage,
	directMessageParams,
	directMessageQuery,
	directMessageReply,
} from "@testify/shared";

/** The Audit tab: everything done with the bot and the dashboard, the direct messages it was sent, and its switches. */
export const ownerAudit = new Hono<ApiBindings>();

ownerAudit.use("*", requireOwner);

ownerAudit.get("/activity", async (context) => {
	const query = parseQuery(context, activityQuery);
	const client = context.get("client");
	const { entries, nextBefore } = await activityPage(query, ACTIVITY_LIMITS.perPage);

	const shown = (entry: StoredActivity): ActivityEntry => ({
		id: entry._id.toHexString(),
		at: entry.at.toISOString(),
		kind: entry.kind,
		developer: entry.developer,
		outcome: entry.outcome,
		reason: entry.reason,
		detail: entry.detail,
		reference: entry.reference,
		actor: { id: entry.actorId, tag: entry.actorTag },
		guild:
			entry.guildId === null ? null : { id: entry.guildId, name: client.guilds.cache.get(entry.guildId)?.name ?? null },
		channelId: entry.channelId,
		surface: entry.surface,
		name: entry.name,
		options: entry.options,
		summary: entry.summary,
		durationMs: entry.durationMs,
	});
	return context.json({ entries: entries.map(shown), next: nextBefore, keepDays: ACTIVITY_LIMITS.keepDays });
});

ownerAudit.get("/summary", async (context) => {
	const since = new Date(Date.now() - DAY_MS);
	const summary: ActivitySummary = { since: since.toISOString(), ...(await activitySummary(since)) };
	return context.json(summary);
});

ownerAudit.get("/direct-messages", async (context) => {
	const query = parseQuery(context, directMessageQuery);
	const client = context.get("client");
	const [{ messages, nextBefore }, settings] = await Promise.all([
		directMessagePage(query, DIRECT_MESSAGE_LIMITS.perPage),
		getActivitySettings(),
	]);

	const page: DirectMessagePage = {
		messages: messages.map((message) => {
			const known = client.users.cache.get(message.authorId);
			return {
				id: message._id.toHexString(),
				at: message.createdAt.toISOString(),
				author: {
					id: message.authorId,
					tag: message.authorTag ?? known?.username ?? null,
					avatarUrl: known?.displayAvatarURL({ size: 64 }) ?? null,
				},
				content: message.content,
				attachmentUrls: message.attachmentUrls,
			};
		}),
		next: nextBefore,
		keepDays: DIRECT_MESSAGE_LIMITS.keepDays,
		recording: settings.directMessages,
	};
	return context.json(page);
});

ownerAudit.post("/direct-messages/:id/reply", async (context) => {
	const { id } = parseParams(context, directMessageParams);
	const { content } = await parseBody(context, directMessageReply);
	const message = await findDirectMessageById(id);
	if (message === null) throw notFound("message_not_found", "That direct message is no longer kept.");

	const client = context.get("client");
	if (!(await replyToDirectMessage(client, message.authorId, content))) {
		throw new ApiProblem(
			409,
			"dms_closed",
			"They do not accept direct messages from the bot, or the account is gone, so nothing was sent.",
		);
	}

	// Who was answered and when, never the words: those are in the conversation itself.
	await auditChange(context, {
		action: "dm.reply",
		summary: `Replied as the bot to a direct message from ${message.authorTag ?? message.authorId}`,
	});
	return context.body(null, 204);
});

ownerAudit.get("/settings", async (context) => context.json(await getActivitySettings()));

ownerAudit.patch("/settings", async (context) => {
	const patch = await parseBody(context, activitySettingsPatch);
	const before = await getActivitySettings();
	await saveActivitySettings(patch, sessionOf(context).userId);
	const after = await getActivitySettings();

	const turned = Object.entries(patch)
		.map(([key, on]) => `${key} ${on ? "on" : "off"}`)
		.join(", ");
	await auditChange(context, { action: "audit.settings", summary: `Turned recording of ${turned}`, before, after });
	return context.json(after);
});
