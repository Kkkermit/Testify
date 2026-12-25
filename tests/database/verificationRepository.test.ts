import { PendingVerify, VerifyConfig } from "@database/models/verification.schema";
import {
	getPendingCode,
	getVerifyConfig,
	issueCode,
	markVerified,
	saveVerifyConfig,
} from "@database/repositories/verificationRepository";
import { describeWithMongo } from "@tests/helpers/mongo";

const GUILD = "900000000000000001";
const MEMBER = "100000000000000001";

/** A code is swept fifteen minutes after `createdAt`, which timestamps make immutable, so a write has to say it may move. */
describe("a verification code asked for again", () => {
	it("starts its fifteen minutes again, in what is sent to the database", async () => {
		const sent = jest.spyOn(PendingVerify.collection, "findOneAndUpdate").mockResolvedValue(null);
		try {
			const before = Date.now();
			await issueCode(GUILD, MEMBER);

			const update = sent.mock.calls[0]?.[1] as { $set?: { createdAt?: Date }; $setOnInsert?: object };
			expect(update.$set?.createdAt?.getTime()).toBeGreaterThanOrEqual(before);
			expect(update.$setOnInsert ?? {}).not.toHaveProperty("createdAt");
		} finally {
			sent.mockRestore();
		}
	});
});

describeWithMongo("verificationRepository", () => {
	it("gives a code asked for again a fresh fifteen minutes, so the sweep cannot take it straight away", async () => {
		await issueCode(GUILD, MEMBER);
		const longAgo = new Date(Date.now() - 14 * 60 * 1_000);
		await PendingVerify.collection.updateOne({ guildId: GUILD, userId: MEMBER }, { $set: { createdAt: longAgo } });

		const code = await issueCode(GUILD, MEMBER);
		const pending = await getPendingCode(GUILD, MEMBER);

		expect(pending?.code).toBe(code);
		expect(pending?.createdAt.getTime()).toBeGreaterThan(longAgo.getTime() + 60 * 1_000);
	});

	it("counts who has verified without reading their ids", async () => {
		expect(await getVerifyConfig(GUILD)).toBeNull();
		await saveVerifyConfig(GUILD, { channelId: "400000000000000001", roleId: "500000000000000001" });
		await markVerified(GUILD, MEMBER);
		await markVerified(GUILD, "100000000000000002");

		const config = await getVerifyConfig(GUILD);
		expect(config).toMatchObject({ roleId: "500000000000000001", verifiedCount: 2 });
		expect(config).not.toHaveProperty("verifiedIds");

		await VerifyConfig.collection.updateOne({ guildId: GUILD }, { $unset: { verifiedIds: "" } });
		expect((await getVerifyConfig(GUILD))?.verifiedCount).toBe(0);
	});
});
