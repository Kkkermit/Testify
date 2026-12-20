import { AutoResponderEntry } from "@database/models/autoResponder.schema";
import {
	createAutoResponder,
	deleteAutoResponder,
	findAutoResponder,
	listAutoResponders,
	purgeAutoResponders,
	updateAutoResponder,
} from "@database/repositories/autoResponderRepository";
import { AUTO_RESPONDER_LIMITS, type AutoResponderInput } from "@testify/shared";
import { describeWithMongo } from "@tests/helpers/mongo";

const GUILD = "900000000000000001";
const OTHER = "900000000000000002";
const BY = "100000000000000001";

const hi = { trigger: "Hi", match: "word", reply: "Hello!" } as const;
const roles = { trigger: "how do I get roles", match: "word", reply: "Pick them in #roles." } as const;

async function add(guildId: string, input: AutoResponderInput): Promise<string> {
	const created = await createAutoResponder(guildId, input, BY);
	if (typeof created === "string") throw new Error(`The responder was refused as ${created}.`);
	return created.id;
}

describeWithMongo("autoResponderRepository", () => {
	it("lists a server's responders oldest first", async () => {
		await createAutoResponder(GUILD, hi, BY);
		await createAutoResponder(GUILD, roles, BY);

		expect((await listAutoResponders(GUILD)).map((responder) => responder.trigger)).toEqual([
			"Hi",
			"how do I get roles",
		]);
	});

	/** Every query filters on the server, so one server's responders never answer in another. */
	it("keeps each server's responders apart", async () => {
		const created = await add(GUILD, hi);

		expect(await listAutoResponders(OTHER)).toEqual([]);
		expect(await findAutoResponder(OTHER, created)).toBeNull();
		expect(await deleteAutoResponder(OTHER, created)).toBe(false);
		expect(await updateAutoResponder(OTHER, created, roles, BY)).toBe("missing");
	});

	/** The unique index is the last word, so two presses at once cannot store the same words twice. */
	it("refuses the same words twice, whatever their case or spacing", async () => {
		await createAutoResponder(GUILD, hi, BY);

		expect(await createAutoResponder(GUILD, { ...hi, trigger: "  hI " }, BY)).toBe("duplicate");
		expect(await createAutoResponder(OTHER, hi, BY)).toMatchObject(hi);
	});

	/** Checking the count before the insert let two added at once both fit under the limit. */
	it("never keeps more than the limit, however many are added at once", async () => {
		const limit = AUTO_RESPONDER_LIMITS.maxPerGuild;
		await Promise.all(
			Array.from({ length: limit - 2 }, (_, index) => add(GUILD, { ...hi, trigger: `t${String(index)}` })),
		);

		const results = await Promise.all(
			Array.from({ length: 5 }, (_, index) =>
				createAutoResponder(GUILD, { ...hi, trigger: `late${String(index)}` }, BY),
			),
		);

		expect(results.filter((result) => result === "full").length).toBeGreaterThanOrEqual(3);
		expect(await AutoResponderEntry.countDocuments({ guildId: GUILD })).toBeLessThanOrEqual(limit);
		expect(await createAutoResponder(OTHER, hi, BY)).toMatchObject(hi);
	});

	it("changes a responder, and refuses words another already has", async () => {
		const first = await add(GUILD, hi);
		const second = await add(GUILD, roles);

		expect(await updateAutoResponder(GUILD, second, { ...roles, match: "exact" }, BY)).toEqual(
			expect.objectContaining({ match: "exact" }),
		);
		expect(await updateAutoResponder(GUILD, second, { ...roles, trigger: "HI" }, BY)).toBe("duplicate");
		expect(await updateAutoResponder(GUILD, first, { ...hi, reply: "Hey" }, BY)).toEqual(
			expect.objectContaining({ trigger: "Hi", reply: "Hey" }),
		);
	});

	/** The handler reads the cache on every message, so a write must be seen by the next one. */
	it("answers from the new list straight after every write", async () => {
		expect(await listAutoResponders(GUILD)).toEqual([]);

		const created = await add(GUILD, hi);
		expect(await listAutoResponders(GUILD)).toHaveLength(1);

		await updateAutoResponder(GUILD, created, { ...hi, reply: "Hey" }, BY);
		expect((await listAutoResponders(GUILD))[0]?.reply).toBe("Hey");

		await deleteAutoResponder(GUILD, created);
		expect(await listAutoResponders(GUILD)).toEqual([]);
	});

	it("treats an id that is not one as missing rather than throwing", async () => {
		expect(await findAutoResponder(GUILD, "nope")).toBeNull();
		expect(await deleteAutoResponder(GUILD, "nope")).toBe(false);
		expect(await updateAutoResponder(GUILD, "nope", hi, BY)).toBe("missing");
	});

	it("forgets a server it leaves, and only that server", async () => {
		await createAutoResponder(GUILD, hi, BY);
		await createAutoResponder(OTHER, hi, BY);

		await purgeAutoResponders(GUILD);

		expect(await AutoResponderEntry.countDocuments({ guildId: GUILD })).toBe(0);
		expect(await listAutoResponders(GUILD)).toEqual([]);
		expect(await listAutoResponders(OTHER)).toHaveLength(1);
	});
});
