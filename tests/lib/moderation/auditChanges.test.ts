import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { Collection, PermissionFlagsBits, PermissionsBitField } from "discord.js";
import { channelChange, memberChange, roleChange, voiceChange } from "@lib/moderation/auditChanges.util";
import { AUDIT_EVENTS } from "@testify/shared";
import { fakeGuild, fakeMember } from "@tests/helpers/roles";

const SOURCES = join(__dirname, "..", "..", "..", "src");

function fieldsOf(entry: { fields?: { name: string; value: string }[] } | null) {
	return Object.fromEntries((entry?.fields ?? []).map(({ name, value }) => [name, value]));
}

it("writes every kind of event the panel offers", () => {
	const files = [
		join(SOURCES, "lib", "moderation", "auditChanges.util.ts"),
		...readdirSync(join(SOURCES, "events"), { recursive: true, encoding: "utf8" })
			.filter((file) => file.endsWith(".event.ts"))
			.map((file) => join(SOURCES, "events", file)),
	];
	const source = files.map((file) => readFileSync(file, "utf8")).join("\n");

	expect(AUDIT_EVENTS.filter((event) => !new RegExp(`(event: |updated\\(\\s*)"${event}"`).test(source))).toEqual([]);
});

describe("what a change says", () => {
	const guild = fakeGuild([
		{ id: "a", position: 1 },
		{ id: "b", position: 2 },
	]);

	it("names whose permissions changed on a channel, and says nothing of one only moved in the list", () => {
		const overwrite = (allow: bigint) => ({
			allow: new PermissionsBitField(allow),
			deny: new PermissionsBitField(0n),
		});
		const channel = (allow: bigint, position: number) =>
			({
				name: "general",
				position,
				guild,
				parent: null,
				permissionOverwrites: { cache: new Collection([["a", overwrite(allow)]]) },
			}) as never;

		expect(channelChange(channel(1n, 1), channel(1n, 2))).toBeNull();
		expect(fieldsOf(channelChange(channel(1n, 1), channel(2n, 1)))).toMatchObject({
			"Permissions changed for": "<@&a>",
		});
	});

	it("says what a role can now do, and can no longer", () => {
		const role = (permission: bigint) =>
			({ name: "Mod", hexColor: "#000000", permissions: new PermissionsBitField(permission) }) as never;

		expect(
			fieldsOf(roleChange(role(PermissionFlagsBits.KickMembers), role(PermissionFlagsBits.BanMembers))),
		).toMatchObject({ "Can now": "ban members", "Can no longer": "kick members" });
	});

	it("says how a member is now when the bot had not seen them before", () => {
		const { member: before } = fakeMember(guild, "1", []);
		const { member: after } = fakeMember(guild, "1", ["a"]);

		expect(memberChange(before, before)).toBeNull();
		const until = new Date("2026-12-01T00:00:00.000Z");
		const held = { communicationDisabledUntil: until, communicationDisabledUntilTimestamp: until.getTime() };
		expect(Object.keys(fieldsOf(memberChange(before, { ...before, ...held } as never)))).toEqual([
			"Member",
			"Timed out until",
		]);
		expect(Object.keys(fieldsOf(memberChange(before, after)))).toContain("Roles given");
		expect(Object.keys(fieldsOf(memberChange({ ...before, partial: true } as never, after)))).toContain("Roles now");
	});

	it("reports a move between voice channels, and not a mute", () => {
		const state = (channelId: string | null) => ({ id: "1", channelId, member: null }) as never;

		expect(voiceChange(state("1"), state("1"))).toBeNull();
		expect(fieldsOf(voiceChange(state("1"), state("2")))).toMatchObject({ Channel: "<#1> → <#2>" });
	});
});
