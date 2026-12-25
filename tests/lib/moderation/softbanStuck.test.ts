import { DiscordAPIError, RESTJSONErrorCodes } from "discord.js";
import { postToCaseLog } from "@lib/moderation/caseActions.util";
import { tellSoftbanStuck } from "@lib/moderation/softbanStuck.util";

jest.mock("@lib/moderation/caseActions.util", () => ({ postToCaseLog: jest.fn() }));

const { MissingPermissions } = RESTJSONErrorCodes;
const REFUSED = new DiscordAPIError(
	{ code: MissingPermissions, message: "" },
	MissingPermissions,
	403,
	"DELETE",
	"",
	{},
);
const MODERATOR = "100000000000000001";
const OWNER = "100000000000000009";

let made = 0;

/** A softban nobody has been told of, in a server where only `reachable` take direct messages. */
function stuck(options: { moderatorId?: string; reachable?: string[] } = {}) {
	made += 1;
	const messaged: string[] = [];
	const send = (id: string) => () => {
		if (options.reachable?.includes(id) !== true) return Promise.reject(new Error("closed"));
		messaged.push(id);
		return Promise.resolve({});
	};
	const warn = jest.fn();
	const guild = {
		id: "900000000000000001",
		name: "Kitchen",
		ownerId: OWNER,
		client: { user: { id: "200000000000000001" }, users: { cache: new Map() }, logger: { warn } },
		members: { fetch: (id: string) => Promise.resolve({ user: { send: send(id) } }) },
	};
	const softban = {
		userId: "100000000000000002",
		moderatorId: options.moderatorId ?? MODERATOR,
		reason: "spam",
		createdAt: new Date(made),
	};
	return {
		messaged,
		warn,
		tell: (error: Error = REFUSED) => tellSoftbanStuck(guild as never, softban as never, error),
	};
}

beforeEach(() => {
	jest.mocked(postToCaseLog).mockReset().mockResolvedValue(true);
});

describe("tellSoftbanStuck", () => {
	it("says once who is still banned, why and what to do, however often the unban is tried", async () => {
		const { tell, messaged } = stuck({ reachable: [MODERATOR] });

		await tell();
		await tell();

		expect(postToCaseLog).toHaveBeenCalledTimes(1);
		const said = JSON.stringify(jest.mocked(postToCaseLog).mock.calls[0]?.[1]);
		for (const part of ["<@100000000000000002>", "Ban Members", "Server Settings", "spam"])
			expect(said).toContain(part);
		expect(messaged).toEqual([]);
	});

	/** The unban can have gone through with only its answer lost, and the job asks again in ten minutes. */
	it("says nothing when nobody refused, since they may be free", async () => {
		await stuck({ reachable: [MODERATOR] }).tell(new Error("aborted"));

		expect(postToCaseLog).not.toHaveBeenCalled();
	});

	it("goes to whoever gave the softban, then to the owner, where there is no case log", async () => {
		jest.mocked(postToCaseLog).mockResolvedValue(false);
		const byMod = stuck({ reachable: [MODERATOR, OWNER] });
		const closed = stuck({ reachable: [OWNER] });
		const byHoneypot = stuck({ moderatorId: "200000000000000001", reachable: [OWNER] });

		for (const { tell } of [byMod, closed, byHoneypot]) await tell();

		expect([byMod.messaged, closed.messaged, byHoneypot.messaged]).toEqual([[MODERATOR], [OWNER], [OWNER]]);
	});

	it("logs a telling that failed instead of throwing, and tries it again next time", async () => {
		const { tell, warn } = stuck();
		jest.mocked(postToCaseLog).mockRejectedValueOnce(new Error("503"));

		await expect(tell()).resolves.toBeUndefined();
		expect(warn).toHaveBeenCalledTimes(1);

		await tell();
		expect(postToCaseLog).toHaveBeenCalledTimes(2);
	});
});
