import { peopleById, personById } from "@lib/discord/people.util";
import { DELETED_USER_ID, DELETED_USER_NAME } from "@testify/shared";

const BOB = { id: "1", username: "bob", displayName: "Bob" };

function clientKnowing(fetch: (id: string) => Promise<unknown>) {
	return { users: { cache: new Map([["1", BOB]]), fetch } } as never;
}

it("names whoever the bot has met, and falls back on the mention", () => {
	const client = clientKnowing(() => Promise.reject(new Error("Unknown User")));

	expect(personById(client, "1")).toBe("`Bob` ([@bob](https://discord.com/users/1))");
	expect(personById(client, "2")).toBe("<@2>");
	expect(personById(client, DELETED_USER_ID)).toBe(DELETED_USER_NAME);
});

it("does not keep a command waiting when Discord is slow to say who somebody is", async () => {
	const nameOf = await peopleById(
		clientKnowing(() => new Promise(() => undefined)),
		["1", "2"],
	);

	expect([nameOf("1"), nameOf("2")]).toEqual(["[@bob](https://discord.com/users/1)", "<@2>"]);
});
