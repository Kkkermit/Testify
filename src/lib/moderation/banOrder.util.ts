import { inOrder } from "@lib/infra/inOrder.util";

/** One ban, softban or unban of the same person at a time, so none lifts or shortens a ban given a moment before. */
export async function banInOrder<T>(guildId: string, userId: string, work: () => Promise<T>): Promise<T> {
	return inOrder(`ban:${guildId}:${userId}`, work);
}
