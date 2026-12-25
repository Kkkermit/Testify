import { setTimeout as sleep } from "node:timers/promises";
import { type Client, type PartialUser, type User } from "discord.js";
import { profileLink } from "@lib/format/format.util";
import { DELETED_USER_ID } from "@testify/shared";

/** A command has three seconds to answer, and Discord takes these one after another. */
const LOOKUP_MS = 1_000;

/** For a card that pings nobody. Where somebody is meant to be pinged, a mention is still the way. */
export function personText(user: User | PartialUser): string {
	return profileLink(user.id, user.username, user.displayName);
}

/** Somebody known by id alone: by name when the bot has met them since it started, and as a mention otherwise. */
export function personById(client: Client, userId: string): string {
	const user = client.users.cache.get(userId);
	return profileLink(userId, user?.username ?? null, user?.displayName);
}

/** For a list of up to 25: the username alone, asking Discord first about whoever the bot has not met. */
export async function peopleById(client: Client, userIds: Iterable<string>): Promise<(userId: string) => string> {
	const ids = [...new Set(userIds)].filter((id) => id !== DELETED_USER_ID);
	const asked = Promise.all(ids.map((id) => client.users.fetch(id).catch(() => null)));
	await Promise.race([asked, sleep(LOOKUP_MS, undefined, { ref: false })]);
	return (userId) => profileLink(userId, client.users.cache.get(userId)?.username ?? null);
}
