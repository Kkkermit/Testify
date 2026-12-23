import { getServers } from "node:dns";
import mongoose from "mongoose";
import { SetupError, toError } from "@core/errors";
import { type Logger } from "@core/logger";

/** The only place a Mongo connection is opened. */

interface ConnectOptions {
	uri: string;
	logger: Logger;
	retries?: number;
	retryDelayMs?: number;
}

let everConnected = false;
/** Set by `disconnectDatabase`, so the disconnect it asks for is not reported as a lost connection. */
let closing = false;

/** Turns the driver's failure into something you can act on. */
export function explainConnectionFailure(error: unknown, uri: string): string {
	const { code } = error as { code?: string };
	const text = messageOf(error);

	if (code === "ECONNREFUSED" && text.includes("querySrv")) {
		const servers = getServers();

		return [
			"Node could not look up the database's address.",
			"",
			"A `mongodb+srv://` string needs a DNS SRV lookup. Node does those with its",
			"own resolver rather than the operating system's, and it could not reach the",
			"servers it was told to use:",
			"",
			`  ${servers.join(", ")}`,
			"",
			"This is why `nslookup` can work while the bot still fails — they do not ask",
			"the same resolver. An address starting `fe80::` above is the usual cause:",
			"that is your router advertised over IPv6, and Node's resolver cannot use it.",
			"",
			"Either of these fixes it:",
			"  1. Set real DNS servers — 1.1.1.1 and 8.8.8.8.",
			"     macOS: System Settings → Network → your connection → Details → DNS.",
			"     Then check `cat /etc/resolv.conf` shows them.",
			"  2. Use a connection string with no SRV lookup in it. In Atlas:",
			"     Connect → Drivers → Node.js 2.2.12 or earlier. It starts `mongodb://`",
			"     and names the hosts directly.",
			"",
			`  Confirm the diagnosis with:  nslookup -type=SRV ${srvHostOf(uri)}`,
			"  If that works but this does not, it is definitely the resolver above.",
		].join("\n");
	}

	if (code === "ENOTFOUND" || code === "ENODATA") {
		return [
			"That database hostname does not exist.",
			"",
			"Check MONGODB_URI for a typo, and that the cluster has not been deleted.",
			"A paused Atlas cluster looks like this too — resume it in Atlas.",
		].join("\n");
	}

	if (isMalformed(error)) {
		return [
			"MONGODB_URI is not a connection string MongoDB can read.",
			"",
			"It looks like mongodb://localhost:27017/testify, or the string Atlas gives",
			"you. If the password contains any of @ : / ? # [ ] % then each of them has",
			"to be percent-encoded, as %40 for @ and %2F for /.",
			"",
			`MongoDB said: ${text}`,
		].join("\n");
	}

	if (isRefusedLogin(error)) {
		return [
			"The database rejected your username or password.",
			"",
			"Check them in Atlas under Database Access. If the password contains any of",
			"@ : / ? # [ ] then it has to be percent-encoded in the connection string.",
		].join("\n");
	}

	if (text.includes("timed out") || text.includes("ServerSelection")) {
		return [
			"The database did not answer in time.",
			"",
			"The usual cause is that your IP address is not allowed. In Atlas go to",
			"Network Access and add your current IP, or 0.0.0.0/0 while you are testing.",
		].join("\n");
	}

	if (text.includes("ECONNREFUSED")) {
		return [
			`Nothing is answering at ${hostOf(uri)}.`,
			"",
			"Start MongoDB there, or check the address and port in MONGODB_URI.",
			"",
			"In Docker, localhost is the bot's own container. Leave MONGODB_URI blank",
			"to use the database docker-compose.yml starts beside it.",
		].join("\n");
	}

	return `Could not connect to MongoDB: ${text}`;
}

const messageOf = (error: unknown): string => (error instanceof Error ? error.message : String(error));

function isMalformed(error: unknown): boolean {
	// By name, because the driver and the package it reads the string with each have a MongoParseError of their own.
	return (
		(error instanceof Error && error.name === "MongoParseError") || messageOf(error).includes("Unable to parse host")
	);
}

function isRefusedLogin(error: unknown): boolean {
	return /Authentication failed|bad auth/.test(messageOf(error));
}

/**
 * The first host and the database, never the login: everything up to the last `@` goes, because a password somebody
 * forgot to percent-encode can hold a `/`, `?` or `@` of its own.
 */
export function databaseAddress(uri: string): { host: string; database: string } | null {
	const scheme = /^mongodb(?:\+srv)?:\/\//.exec(uri);
	if (scheme === null) return null;

	const afterLogin = uri.slice(scheme[0].length).split("@").at(-1) ?? "";
	const match = /^([^/?]+)(?:\/([^?]*))?/.exec(afterLogin);
	if (match === null) return null;

	return { host: (match[1] ?? "").split(",")[0] ?? "", database: match[2] ?? "" };
}

/** The host alone, since a connection string can carry a password and this is printed. */
function hostOf(uri: string): string {
	return databaseAddress(uri)?.host ?? "the configured address";
}

function srvHostOf(uri: string): string {
	const host = uri.startsWith("mongodb+srv://") ? databaseAddress(uri)?.host : undefined;
	return host === undefined ? "your-cluster-host" : `_mongodb._tcp.${host}`;
}

export async function connectDatabase(options: ConnectOptions): Promise<typeof mongoose> {
	const retries = options.retries ?? 5;
	const retryDelayMs = options.retryDelayMs ?? 2_000;

	mongoose.set("strictQuery", true);
	closing = false;

	mongoose.connection.on("disconnected", () => {
		// Only worth saying after a connection has been lost, and not when shutting down closed it.
		if (everConnected && !closing)
			options.logger.warn("[DATABASE] Lost the connection to MongoDB. Mongoose is reconnecting on its own.");
	});
	mongoose.connection.on("reconnected", () => {
		options.logger.info("[DATABASE] Reconnected to MongoDB.");
	});
	mongoose.connection.on("error", (error: unknown) => {
		// The retry loop below reports a failure to connect, so this would only say the same thing twice.
		if (everConnected && !closing)
			options.logger.error({ err: toError(error) }, "[DATABASE_ERROR] The MongoDB connection reported an error.");
	});

	for (let attempt = 1; attempt <= retries; attempt += 1) {
		try {
			await mongoose.connect(options.uri, { serverSelectionTimeoutMS: 10_000 });
			everConnected = true;
			options.logger.debug({ database: mongoose.connection.name }, "[DATABASE] Connected to MongoDB.");
			return mongoose;
		} catch (error) {
			const hopeless = isMalformed(error) || isRefusedLogin(error);
			if (hopeless || attempt === retries) throw new SetupError(explainConnectionFailure(error, options.uri));

			const delay = retryDelayMs * attempt;
			options.logger.warn(
				`[DATABASE] Cannot reach MongoDB at ${hostOf(options.uri)} yet (try ${String(attempt)} of ${String(retries)}). ` +
					`Trying again in ${String(delay / 1000)}s — is it running?`,
			);
			await new Promise((done) => setTimeout(done, delay));
		}
	}

	throw new Error("unreachable");
}

export function databaseConnected(): boolean {
	return mongoose.connection.readyState === mongoose.ConnectionStates.connected;
}

export function databaseLost(): boolean {
	return everConnected && !closing && !databaseConnected();
}

const RECONNECT_WAIT_MS = 1_500;
const RECONNECT_POLL_MS = 100;

let returning: Promise<boolean> | null = null;

/**
 * Gives a lost connection a moment to come back, as it does while a cluster picks a new primary. Everybody shares one
 * wait, so messages are handled in the order they were sent.
 */
export function databaseBack(): Promise<boolean> {
	if (returning === null && !databaseLost()) return Promise.resolve(true);

	returning ??= waitForDatabase().finally(() => (returning = null));
	return returning;
}

async function waitForDatabase(): Promise<boolean> {
	const giveUpAt = Date.now() + RECONNECT_WAIT_MS;
	while (databaseLost()) {
		if (Date.now() >= giveUpAt) return false;
		await new Promise((done) => setTimeout(done, RECONNECT_POLL_MS));
	}
	return true;
}

/** Round-trip time of one `ping`, or null when there is no connection or it did not answer in time. */
export async function pingDatabase(timeoutMs = 2_000): Promise<number | null> {
	const db = mongoose.connection.db;
	if (!databaseConnected() || db === undefined) return null;

	const started = performance.now();
	let timer: NodeJS.Timeout | undefined;
	const expired = new Promise<"timeout">((resolve) => {
		timer = setTimeout(() => resolve("timeout"), timeoutMs);
	});

	try {
		const answer = await Promise.race([db.command({ ping: 1 }), expired]);
		return answer === "timeout" ? null : Math.round(performance.now() - started);
	} catch {
		return null;
	} finally {
		clearTimeout(timer);
	}
}

export async function disconnectDatabase(): Promise<void> {
	closing = true;
	if (mongoose.connection.readyState === mongoose.ConnectionStates.disconnected) return;
	await mongoose.disconnect();
}
