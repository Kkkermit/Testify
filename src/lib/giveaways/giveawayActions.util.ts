import { type GiveawaysManager } from "discord-giveaways";
import { type Guild, PermissionFlagsBits, type User } from "discord.js";
import { SECOND_MS } from "@config/constants";
import { type TestifyClient } from "@core/client";
import { toError, UserFacingError } from "@core/errors";
import { Giveaway, type GiveawayRecord } from "@database/models/giveaway.schema";
import { requireSendable } from "@lib/discord/channelPick.util";
import { requirePostable } from "@lib/discord/channels.util";
import { giveaways } from "@lib/giveaways/giveaways.util";
import { GIVEAWAY_POST, type GiveawayRow } from "@testify/shared";

/** The post carries an embed and the reaction people enter with, which Discord refuses without the message history. */
export const GIVEAWAY_PERMISSIONS = [
	PermissionFlagsBits.EmbedLinks,
	PermissionFlagsBits.AddReactions,
	PermissionFlagsBits.ReadMessageHistory,
] as const;

const ANSWER_WITHIN_MS = 15 * SECOND_MS;

/** `discord-giveaways` never settles when a call to Discord fails part-way, so waiting for it has to end here. */
async function answered<T>(work: Promise<T>): Promise<T> {
	let timer: NodeJS.Timeout | undefined;
	const late = new Promise<never>((_, reject) => {
		timer = setTimeout(() => {
			reject(new UserFacingError("Discord did not finish that. Look at the giveaway's channel, then try again."));
		}, ANSWER_WITHIN_MS);
	});

	return Promise.race([work, late]).finally(() => {
		clearTimeout(timer);
	});
}

function loadedManager(client: TestifyClient): GiveawaysManager {
	const manager = giveaways(client);
	if (!manager.ready) throw new UserFacingError("Giveaways are still loading after a restart. Try again in a moment.");
	return manager;
}

interface StartGiveaway {
	channelId: string;
	prize: string;
	winnerCount: number;
	durationMs: number;
	hostedBy: User;
}

export async function startGiveaway(client: TestifyClient, guild: Guild, draft: StartGiveaway): Promise<void> {
	const channel = await requireSendable(guild, draft.channelId);
	requirePostable(channel, "en", GIVEAWAY_PERMISSIONS);

	await answered(
		loadedManager(client).start(channel, {
			prize: draft.prize,
			winnerCount: draft.winnerCount,
			duration: draft.durationMs,
			hostedBy: draft.hostedBy,
			messages: GIVEAWAY_POST,
			// The prize is typed by whoever started it, so its win message pings people and never a role or everyone.
			allowedMentions: { parse: ["users"] },
		}),
	);
}

const MISSING = "I could not find a giveaway with that message ID.";

/** `discord-giveaways` finds a giveaway by message id in every server, so each action first checks it is this one's. */
function managerFor(client: TestifyClient, guildId: string, messageId: string): GiveawaysManager {
	const manager = loadedManager(client);
	if (!manager.giveaways.some((giveaway) => giveaway.messageId === messageId && giveaway.guildId === guildId)) {
		throw new UserFacingError(MISSING);
	}
	return manager;
}

/** The library says why it will not do something in a bare string; anything else it rejects with is a real failure. */
function refusedAs(message: string): (reason: unknown) => never {
	return (reason) => {
		throw typeof reason === "string" ? new UserFacingError(message) : toError(reason);
	};
}

export async function endGiveaway(client: TestifyClient, guildId: string, messageId: string): Promise<void> {
	await answered(
		managerFor(client, guildId, messageId)
			.end(messageId)
			.catch(refusedAs("That giveaway has already ended, or I cannot see its message any more.")),
	);
}

export async function rerollGiveaway(client: TestifyClient, guildId: string, messageId: string): Promise<void> {
	await answered(
		managerFor(client, guildId, messageId)
			.reroll(messageId)
			.catch(refusedAs("That giveaway has not ended yet, or I cannot see its message any more.")),
	);
}

export async function deleteGiveaway(client: TestifyClient, guildId: string, messageId: string): Promise<void> {
	await answered(managerFor(client, guildId, messageId).delete(messageId).catch(refusedAs(MISSING)));
}

/** Newest first: a manager opening the screen wants whatever is running now, not the oldest thing they ever ran. */
export async function listGiveaways(client: TestifyClient, guildId: string): Promise<GiveawayRow[]> {
	const rows = await Giveaway.find({ guildId }).sort({ startAt: -1 }).limit(50).lean<GiveawayRecord[]>().exec();

	return rows.map((record) => toRow(record, client));
}

/** One giveaway of this server's by its message, however long ago it ran. */
export async function findGiveaway(
	client: TestifyClient,
	guildId: string,
	messageId: string,
): Promise<GiveawayRow | null> {
	const record = await Giveaway.findOne({ guildId, messageId }).lean<GiveawayRecord>().exec();

	return record === null ? null : toRow(record, client);
}

function toRow(record: GiveawayRecord, client: TestifyClient): GiveawayRow {
	return {
		messageId: record.messageId,
		channelId: record.channelId,
		prize: record.prize,
		winnerCount: record.winnerCount,
		startAt: new Date(record.startAt).toISOString(),
		endAt: new Date(record.endAt).toISOString(),
		ended: record.ended,
		winners: (record.winnerIds ?? []).map((id) => ({ id, tag: client.users.cache.get(id)?.tag ?? null })),
		hostedBy: record.hostedBy ?? null,
	};
}
