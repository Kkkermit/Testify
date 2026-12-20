import { createServer, type AddressInfo } from "node:net";
import mongoose from "mongoose";
import { connectOptions, describeWithMongo } from "@tests/helpers/mongo";

/** What the first handshake a connection sends says about the client, read by a server that answers nothing. */
async function handshakeClient(): Promise<unknown> {
	const connection = mongoose.createConnection();
	const client = await new Promise<unknown>((resolve) => {
		const server = createServer((socket) => {
			socket.once("data", (message: Buffer) => {
				// OP_QUERY: a 16-byte header, 4 bytes of flags, the collection name to its NUL, then skip and limit.
				const nameEnd = message.indexOf(0, 20);
				resolve(mongoose.mongo.BSON.deserialize(message.subarray(nameEnd + 9))["client"]);
				socket.destroy();
				server.close();
			});
		});
		server.listen(0, "127.0.0.1", () => {
			const { port } = server.address() as AddressInfo;
			connection
				.openUri(`mongodb://127.0.0.1:${String(port)}`, { ...connectOptions("1"), serverSelectionTimeoutMS: 2_000 })
				.catch(() => undefined);
		});
	});
	await connection.close();
	return client;
}

/** Inside Jest the driver could not load `os`, sent empty client metadata, and every database suite was refused. */
it("says who the client is when the suites connect", async () => {
	expect(await handshakeClient()).toMatchObject({ driver: { name: expect.stringContaining("nodejs") as unknown } });
});

describeWithMongo("the test database", () => {
	/** A run fixture dated 1 August expired on 31 August, and the TTL sweep then deleted it while its test still ran. */
	it("never deletes expired fixtures in the middle of a test", async () => {
		const answer = await mongoose.connection.db?.admin().command({ getParameter: 1, ttlMonitorEnabled: 1 });

		expect(answer?.["ttlMonitorEnabled"]).toBe(false);
	});
});
