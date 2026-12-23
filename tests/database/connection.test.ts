import { getServers } from "node:dns";
import mongoose from "mongoose";
import {
	connectDatabase,
	databaseAddress,
	disconnectDatabase,
	explainConnectionFailure,
	pingDatabase,
} from "@database/connection";

const SECRET = "sup3rs3cr3tw0rd";
const URI = `mongodb+srv://user:${SECRET}@cluster0.example.mongodb.net/testify`;

function driverError(message: string, code?: string): Error {
	return Object.assign(new Error(message), code === undefined ? {} : { code });
}

describe("explainConnectionFailure", () => {
	it("recognises a refused SRV lookup as a DNS problem", () => {
		const explanation = explainConnectionFailure(
			driverError("querySrv ECONNREFUSED _mongodb._tcp.cluster0.example.mongodb.net", "ECONNREFUSED"),
			URI,
		);

		expect(explanation).toContain("could not look up the database's address");
		expect(explanation).toContain("1.1.1.1");
		expect(explanation).not.toContain("Authentication");
	});

	it("names the resolvers Node was actually using, which is the thing to change", () => {
		const explanation = explainConnectionFailure(driverError("querySrv ECONNREFUSED", "ECONNREFUSED"), URI);

		for (const server of getServers()) expect(explanation).toContain(server);
		expect(explanation).toContain("fe80::");
	});

	it("explains why nslookup can succeed while the bot fails", () => {
		const explanation = explainConnectionFailure(driverError("querySrv ECONNREFUSED", "ECONNREFUSED"), URI);
		expect(explanation).toContain("do not ask");
	});

	it("tells you the exact command to check it with", () => {
		const explanation = explainConnectionFailure(driverError("querySrv ECONNREFUSED", "ECONNREFUSED"), URI);
		expect(explanation).toContain("nslookup -type=SRV _mongodb._tcp.cluster0.example.mongodb.net");
	});

	it("copes with a connection string it cannot parse", () => {
		const explanation = explainConnectionFailure(driverError("querySrv ECONNREFUSED", "ECONNREFUSED"), "nonsense");
		expect(explanation).toContain("your-cluster-host");
	});

	it("points at a typo or a paused cluster when the host does not exist", () => {
		expect(explainConnectionFailure(driverError("getaddrinfo ENOTFOUND", "ENOTFOUND"), URI)).toContain("paused");
	});

	it("points at Database Access when the credentials are rejected", () => {
		const explanation = explainConnectionFailure(driverError("bad auth : Authentication failed."), URI);

		expect(explanation).toContain("username or password");
		expect(explanation).toContain("percent-encoded");
	});

	it("points at the IP allow list when it times out", () => {
		const explanation = explainConnectionFailure(driverError("Server selection timed out after 10000 ms"), URI);
		expect(explanation).toContain("Network Access");
	});

	it("names the address nothing answers at, and what localhost means in Docker", () => {
		const uri = `mongodb://user:${SECRET}@localhost:27017/testify`;
		const explanation = explainConnectionFailure(driverError("connect ECONNREFUSED 127.0.0.1:27017"), uri);

		expect(explanation).toContain("Nothing is answering at localhost:27017");
		expect(explanation).toContain("In Docker");
		expect(explanation).not.toContain(SECRET);
	});

	it("falls back to the driver's own message for anything else", () => {
		expect(explainConnectionFailure(driverError("something odd happened"), URI)).toContain("something odd happened");
	});

	it("never leaks the password into the explanation", () => {
		for (const error of [
			driverError("querySrv ECONNREFUSED", "ECONNREFUSED"),
			driverError("bad auth : Authentication failed."),
			driverError("Server selection timed out"),
		]) {
			expect(explainConnectionFailure(error, URI)).not.toContain(SECRET);
		}
	});
});

/** A password somebody forgot to percent-encode, with each character that once cut the address short. */
const UNESCAPED = ["mongodb+srv://bot:Pa/ss", "mongodb://bot:Pa?ss", "mongodb://bot:Pa@ss"].map(
	(login) => `${login}${SECRET}@cluster0.example.mongodb.net/testify`,
);

describe("databaseAddress", () => {
	it("reads the first host and the database", () => {
		expect(databaseAddress(URI)).toEqual({ host: "cluster0.example.mongodb.net", database: "testify" });
		expect(databaseAddress("mongodb://a:27017,b:27017/x?replicaSet=rs")).toEqual({ host: "a:27017", database: "x" });
		expect(databaseAddress("nonsense")).toBeNull();
	});

	/** The driver refuses such a string, but the wipe script prints its host before it does. */
	it("never shows any part of a password that was not percent-encoded", () => {
		for (const uri of UNESCAPED) {
			const shown = JSON.stringify(databaseAddress(uri));
			expect(shown).not.toMatch(/Pa|ss|bot/);
			expect(shown).not.toContain(SECRET);
		}
	});
});

describe("pingDatabase", () => {
	const connection = mongoose.connection as unknown as { readyState: number; db: unknown };
	const original = { readyState: connection.readyState, db: connection.db };

	afterEach(() => {
		Object.defineProperty(connection, "readyState", { value: original.readyState, configurable: true });
		Object.defineProperty(connection, "db", { value: original.db, configurable: true });
	});

	function connectedWith(command: () => Promise<unknown>): void {
		Object.defineProperty(connection, "readyState", { value: mongoose.ConnectionStates.connected, configurable: true });
		Object.defineProperty(connection, "db", { value: { command }, configurable: true });
	}

	it("answers null without a connection rather than waiting on one", async () => {
		await expect(pingDatabase()).resolves.toBeNull();
	});

	it("times one round trip", async () => {
		connectedWith(() => Promise.resolve({ ok: 1 }));

		await expect(pingDatabase()).resolves.toEqual(expect.any(Number));
	});

	it("gives up on a ping that never answers", async () => {
		connectedWith(() => new Promise(() => undefined));

		await expect(pingDatabase(20)).resolves.toBeNull();
	});

	it("treats a refused ping as no answer", async () => {
		connectedWith(() => Promise.reject(new Error("not primary")));

		await expect(pingDatabase()).resolves.toBeNull();
	});
});

describe("what the connection reports about itself", () => {
	const events = ["disconnected", "reconnected", "error"] as const;
	const before = Object.fromEntries(events.map((event) => [event, mongoose.connection.listeners(event)]));

	afterEach(() => {
		for (const event of events) {
			for (const listener of mongoose.connection.listeners(event)) {
				if (!before[event]?.includes(listener)) mongoose.connection.off(event, listener as () => void);
			}
		}
		jest.restoreAllMocks();
	});

	/** Shutting down closed the connection, and the log said it had been lost and Mongoose was reconnecting. */
	it("warns about a connection that is lost, and not about the one shutting down closes", async () => {
		jest.spyOn(mongoose, "connect").mockResolvedValue(mongoose);
		const logger = { warn: jest.fn(), info: jest.fn(), error: jest.fn(), debug: jest.fn() };
		await connectDatabase({ uri: URI, logger: logger as never });

		mongoose.connection.emit("disconnected");
		await disconnectDatabase();
		mongoose.connection.emit("disconnected");

		expect(logger.warn).toHaveBeenCalledTimes(1);
		expect(logger.warn).toHaveBeenCalledWith(expect.stringMatching(/Lost the connection/));
	});

	it("names the host it is retrying without any part of the login", async () => {
		const logger = { warn: jest.fn(), info: jest.fn(), error: jest.fn(), debug: jest.fn() };
		jest.spyOn(mongoose, "connect").mockRejectedValue(new Error("connect ECONNREFUSED"));

		for (const uri of UNESCAPED) {
			await expect(connectDatabase({ uri, logger: logger as never, retries: 2, retryDelayMs: 0 })).rejects.toThrow();
		}

		const warned = JSON.stringify(logger.warn.mock.calls);
		expect(warned).toContain("cluster0.example.mongodb.net");
		expect(warned).not.toMatch(/Pa|bot:/);
		expect(warned).not.toContain(SECRET);
	});

	/** A typo in the connection string was tried five times over twenty seconds, asking whether MongoDB was running. */
	it("does not retry a string MongoDB cannot read or a login it refused", async () => {
		const logger = { warn: jest.fn(), info: jest.fn(), error: jest.fn(), debug: jest.fn() };
		const connect = jest.spyOn(mongoose, "connect");
		const malformed = Object.assign(new Error("Password contains unescaped characters"), { name: "MongoParseError" });

		connect.mockRejectedValueOnce(malformed);
		await expect(connectDatabase({ uri: URI, logger: logger as never })).rejects.toThrow(/percent-encoded/);
		connect.mockRejectedValueOnce(new Error("bad auth : Authentication failed."));
		await expect(connectDatabase({ uri: URI, logger: logger as never })).rejects.toThrow(/username or password/);

		expect(connect).toHaveBeenCalledTimes(2);
		expect(logger.warn).not.toHaveBeenCalled();
	});
});
