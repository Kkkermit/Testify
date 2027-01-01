import { setTimeout as sleep } from "node:timers/promises";
import mongoose, { type IndexDefinition, type IndexOptions, type Model, mongo, Schema } from "mongoose";
import { MINUTE_MS } from "@config/constants";
import { toError } from "@core/errors";
import { type Logger } from "@core/logger";

/** Built by an earlier version, and dropped at start because leaving one out of a schema does not remove it. */
const RETIRED_INDEXES = [
	// Left by the JavaScript bot on a field nothing writes now, so only one server could ever save.
	{ collection: "treasureconfigs", index: "Guild_1" },
	// Every payment and purchase had to update these two, and only a rank by wallet or bank alone read them.
	{ collection: "economies", index: "guildId_1_wallet_-1" },
	{ collection: "economies", index: "guildId_1_bank_-1" },
	// No case is ever looked up by its date.
	{ collection: "modcases", index: "guildId_1_createdAt_-1" },
];
const NOTHING_TO_DROP = new Set(["IndexNotFound", "NamespaceNotFound"]);
/** MongoDB finishes an index only once every member of a replica set has it, so one that is down would hold the login. */
const LONGEST_WAIT_MS = MINUTE_MS;

type AnyModel = Model<Record<string, unknown>>;

export async function buildIndexes(logger: Logger, longestWaitMs = LONGEST_WAIT_MS): Promise<void> {
	const built = buildAll(logger).then(() => true);
	if (await Promise.race([built, sleep(longestWaitMs, false, { ref: false })])) return;

	logger.warn("[DATABASE] The database is still building its indexes. The bot starts without waiting any longer.");
}

async function buildAll(logger: Logger): Promise<void> {
	for (const { collection, index } of RETIRED_INDEXES) await dropIndex(collection, index, logger);
	await Promise.all(Object.values<AnyModel>(mongoose.models).map((model) => buildFor(model, logger)));
}

async function buildFor(model: AnyModel, logger: Logger): Promise<void> {
	try {
		await model.init();
	} catch {
		for (const [keys, options] of model.schema.indexes()) await buildOne(model, keys, options, logger);
	}
}

/** The JavaScript bot's records share these collections without a `guildId`, which a unique index counts as duplicates. */
function withoutOldRecords(model: AnyModel, keys: IndexDefinition, options: IndexOptions): IndexOptions | null {
	const [field = ""] = Object.keys(keys);
	if (options.unique !== true || !(model.schema.path(field) instanceof Schema.Types.String)) return null;

	const own = { [field]: { $gt: "" } };
	return { ...options, partialFilterExpression: Object.assign(own, options.partialFilterExpression) };
}

async function buildOne(model: AnyModel, keys: IndexDefinition, options: IndexOptions, logger: Logger): Promise<void> {
	const { name } = model.collection;
	const create = (wanted: IndexOptions): Promise<string> =>
		mongoose.connection
			.collection(name)
			.createIndex(keys as mongo.IndexSpecification, wanted as mongo.CreateIndexesOptions);

	try {
		await create(options).catch((error: unknown) => {
			const fallback = withoutOldRecords(model, keys, options);
			if (fallback === null) throw error;
			return create(fallback);
		});
	} catch (error) {
		logger.warn(
			{ err: toError(error), collection: name, index: Object.keys(keys) },
			"[DATABASE] Could not build an index, so records in that collection may be saved twice or read slowly. It is tried again at the next start.",
		);
	}
}

async function dropIndex(collection: string, index: string, logger: Logger): Promise<void> {
	try {
		await mongoose.connection.collection(collection).dropIndex(index);
	} catch (error) {
		if (error instanceof mongo.MongoServerError && NOTHING_TO_DROP.has(error.codeName ?? "")) return;
		logger.warn(
			{ err: toError(error), collection, index },
			"[DATABASE] Could not remove an index the bot no longer uses. It is tried again at the next start.",
		);
	}
}
