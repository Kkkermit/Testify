import { AuditLogConfig, type AuditLogSettings } from "@database/models/auditLog.schema";
import { UPSERT } from "@database/query.util";
import { ReadCache } from "@database/readCache.util";
import { AUDIT_EVENTS, type AuditEvent, type AuditRoute, type AuditScope, isAuditScope } from "@testify/shared";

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

export interface AuditLogChanges {
	channelId?: string | undefined;
	enabledLogs?: string[] | undefined;
	/** Null takes a scope's own channel away. */
	routes?: { scope: AuditScope; channelId: string | null }[] | undefined;
}

/** Changes only what is given, in one write, so two managers changing different scopes both keep theirs; false when off. */
export async function changeAuditLog(guildId: string, changes: AuditLogChanges): Promise<boolean> {
	const { channelId, enabledLogs, routes = [] } = changes;
	const touched = routes.map(({ scope }) => scope);
	const others = {
		$filter: { input: { $ifNull: ["$routes", []] }, cond: { $not: [{ $in: ["$$this.scope", touched] }] } },
	};
	const chosen = routes.filter((route): route is AuditRoute => route.channelId !== null);

	return write(guildId, [
		{
			$set: {
				...(channelId === undefined ? {} : { channelId }),
				...(enabledLogs === undefined ? {} : { enabledLogs }),
				routes: { $concatArrays: [others, chosen] },
			},
		},
	]);
}

/** Decides `among` and leaves every other event as it is stored now; false when the log has been turned off since. */
export async function chooseAuditEvents(
	guildId: string,
	among: readonly AuditEvent[],
	on: readonly AuditEvent[],
): Promise<boolean> {
	const stored = { $cond: [{ $in: ["all", "$enabledLogs"] }, [...AUDIT_EVENTS], "$enabledLogs"] };
	const others = { $filter: { input: stored, cond: { $not: [{ $in: ["$$this", [...among]] }] } } };

	return write(guildId, [
		{ $set: { enabledLogs: { $concatArrays: [others, [...on]] } } },
		{
			$set: {
				enabledLogs: { $cond: [{ $setIsSubset: [[...AUDIT_EVENTS], "$enabledLogs"] }, ["all"], "$enabledLogs"] },
			},
		},
	]);
}

async function write(guildId: string, stages: Record<"$set", object>[]): Promise<boolean> {
	try {
		const written = await AuditLogConfig.updateOne({ guildId }, stages, { updatePipeline: true }).exec();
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
