import { PermissionFlagsBits } from "discord.js";
import { Hono } from "hono";
import { auditChange } from "@api/audit";
import { actorOf, type ApiBindings, guildOf, readerOf } from "@api/context";
import { badRequest, forbidden, notFound } from "@api/errors";
import { holdsPermission, requirePermission } from "@api/middleware/reach";
import { requireGuild } from "@api/middleware/session";
import { parseBody, parseParams } from "@api/validate";
import { deleteTicketSetup } from "@database/repositories/ticketRepository";
import {
	applyTickets,
	closeTicketFrom,
	deleteTranscriptFor,
	lookUpTranscript,
	normaliseTicketSetup,
	readOpenTickets,
	readTickets,
	readTranscriptList,
} from "@lib/tickets";
import { openTicketParams, ticketPatch, transcriptParams, type TranscriptView } from "@testify/shared";

export const tickets = new Hono<ApiBindings>();

tickets.use("*", requireGuild);

tickets.get("/", async (context) => context.json(await readTickets(guildOf(context))));

tickets.patch("/", async (context) => {
	const guild = guildOf(context);
	const body = await parseBody(context, ticketPatch);

	const result = await applyTickets(
		guild,
		body,
		guild.roles.everyone.id,
		holdsPermission(context, PermissionFlagsBits.MentionEveryone),
	);
	if ("problem" in result) throw badRequest(result.problem);

	await auditChange(context, {
		action: body.publish === true ? "tickets.publish" : "tickets.update",
		summary: body.publish === true ? "Posted the ticket panel" : "Changed the ticket settings",
	});

	return context.json(result.settings);
});

/** Existing ticket channels are left alone, so turning the system off never deletes somebody's open thread. */
tickets.delete("/", async (context) => {
	const guild = guildOf(context);

	if (!(await deleteTicketSetup(guild.id))) throw notFound("tickets_not_found", "Tickets were not set up here.");
	await auditChange(context, { action: "tickets.disable", summary: "Turned the ticket system off" });

	return context.json(normaliseTicketSetup(null));
});

tickets.get("/open", async (context) =>
	context.json(await readOpenTickets(context.get("client"), guildOf(context), readerOf(context))),
);

/** The closer is named in the transcript, so it is the person signed in, fetched as Discord knows them. */
tickets.post("/open/:channelId/close", async (context) => {
	const guild = guildOf(context);
	const { channelId } = parseParams(context, openTicketParams);
	const client = context.get("client");
	const closer = await client.users.fetch(actorOf(context).id).catch(() => null);
	if (closer === null) throw notFound("user_not_found", "Discord does not know your account right now. Try again.");

	await closeTicketFrom(client, guild, channelId, closer, readerOf(context));
	await auditChange(context, { action: "tickets.close", summary: "Closed a ticket", after: { channelId } });

	return context.json(await readOpenTickets(client, guild, readerOf(context)));
});

/** Closed tickets whose transcript channel the reader can see, as Discord would show them the posts. */
tickets.get("/transcripts", async (context) =>
	context.json(await readTranscriptList(guildOf(context), readerOf(context))),
);

/** Read from the post in Discord, which is where the words are; the bot keeps only what lists it. */
tickets.get("/transcripts/:transcriptId", async (context) => {
	const guild = guildOf(context);
	const { transcriptId } = parseParams(context, transcriptParams);
	const found = await lookUpTranscript(context.get("client"), guild, transcriptId, readerOf(context));

	if (found.status === "missing") throw notFound("transcript_not_found", "There is no such transcript here.");
	if (!found.read.found) {
		throw found.read.reason === "gone"
			? notFound("transcript_gone", "The transcript's post has been deleted from Discord.")
			: notFound("transcript_unreadable", "The transcript's file could not be read.");
	}

	const view: TranscriptView = {
		summary: found.summary,
		transcript: found.read.transcript,
		images: found.read.images,
		discordUrl: `https://discord.com/channels/${guild.id}/${found.record.channelId}/${found.record.messageId}`,
		canDelete: found.canDelete,
	};
	return context.json(view);
});

/** Deleting the post in Discord asks Manage Messages in its channel; the server-wide permission is asked first. */
tickets.delete("/transcripts/:transcriptId", requirePermission(PermissionFlagsBits.ManageMessages), async (context) => {
	const guild = guildOf(context);
	const { transcriptId } = parseParams(context, transcriptParams);
	const outcome = await deleteTranscriptFor(context.get("client"), guild, transcriptId, readerOf(context));

	if (outcome === "missing") throw notFound("transcript_not_found", "There is no such transcript here.");
	if (outcome === "refused") {
		throw forbidden("missing_permission", "You need the Manage Messages permission in the transcript channel.");
	}

	await auditChange(context, {
		action: "tickets.transcriptDelete",
		summary: "Deleted a ticket transcript",
		after: { transcriptId },
	});
	return context.json(await readTranscriptList(guild, readerOf(context)));
});
