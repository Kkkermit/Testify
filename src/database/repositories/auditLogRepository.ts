import { AuditLogConfig, type AuditLogSettings } from "@database/models/auditLog.schema";
import { UPSERT } from "@database/query.util";
import { ReadCache } from "@database/readCache.util";
import { type AuditRoute, type AuditScope, isAuditScope } from "@testify/shared";

/** Asked on every deleted message, edit and voice move, so the answer is cached and replaced on every write. */
const cache = new ReadCache<AuditLogSettings | null>();

type OnDisk = Omit<AuditLogSettings, "routes"> & Partial<Pick<AuditLogSettings, "routes">>;

/** A record from before channels of their own has no routes, and one for an event since renamed is left out. */
function normalise(stored: OnDisk | null): AuditLogSettings | null {
	return stored === null
		? null
		: { ...stored, routes: (stored.routes ?? []).filter(({ scope }) => isAuditScope(scope)) };
}

export async function getAuditLogConfig(guildId: string): Promise<AuditLogSettings | null> {
	return cache.read(guildId, async () => normalise(await AuditLogConfig.findOne({ guildId }).lean<OnDisk>().exec()));
}

/** Leaves the channels chosen for groups and events as they are when `routes` is not given. */
export async function setAuditLogConfig(
	guildId: string,
	channelId: string,
	enabledLogs: string[],
	routes?: AuditRoute[],
): Promise<void> {
	try {
		await AuditLogConfig.findOneAndUpdate(
			{ guildId },
			{ $set: { channelId, enabledLogs, ...(routes === undefined ? {} : { routes }) } },
			UPSERT,
		).exec();
	} finally {
		cache.forget(guildId);
	}
}

/** Changes which events are logged, and nothing else; false when the log has been turned off since. */
export async function setAuditLogEvents(guildId: string, enabledLogs: string[]): Promise<boolean> {
	try {
		return (await AuditLogConfig.updateOne({ guildId }, { $set: { enabledLogs } }).exec()).matchedCount > 0;
	} finally {
		cache.forget(guildId);
	}
}

/** One group's or event's channel, or none; in one write, so two managers setting two scopes both keep theirs. */
export async function setAuditLogRoute(guildId: string, scope: AuditScope, channelId: string | null): Promise<boolean> {
	const others = { $filter: { input: { $ifNull: ["$routes", []] }, cond: { $ne: ["$$this.scope", scope] } } };
	const routes = channelId === null ? others : { $concatArrays: [others, [{ scope, channelId }]] };

	try {
		const written = await AuditLogConfig.updateOne({ guildId }, [{ $set: { routes } }], {
			updatePipeline: true,
		}).exec();
		return written.matchedCount > 0;
	} finally {
		cache.forget(guildId);
	}
}

export async function disableAuditLog(guildId: string): Promise<boolean> {
	try {
		return (await AuditLogConfig.deleteOne({ guildId }).exec()).deletedCount > 0;
	} finally {
		cache.forget(guildId);
	}
}

export async function purgeAuditLog(guildId: string): Promise<void> {
	await AuditLogConfig.deleteMany({ guildId }).exec();
	cache.forget(guildId);
}

export function clearAuditLogCache(): void {
	cache.clear();
}
