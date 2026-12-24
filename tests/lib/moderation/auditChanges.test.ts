import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { Collection, PermissionFlagsBits, PermissionsBitField } from "discord.js";
import { channelChange, roleChange } from "@lib/moderation/auditChanges.util";
import { type AuditEntry } from "@lib/moderation/auditPost.util";
import { AUDIT_EVENTS } from "@testify/shared";
import { fakeGuild } from "@tests/helpers/roles";

const SOURCES = join(__dirname, "..", "..", "..", "src");

function linesOf(entry: AuditEntry | null): Record<string, string> {
	return Object.fromEntries((entry?.lines ?? []).map(({ label, value }) => [label, value]));
}

it("writes every kind of event the panel offers", () => {
	const files = [
		...["auditChanges", "auditMembers", "auditMessages"].map((name) =>
			join(SOURCES, "lib", "moderation", `${name}.util.ts`),
		),
		join(SOURCES, "lib", "honeypot", "honeypotAudit.util.ts"),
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

	it("says whose permissions changed on a channel and to what, and says nothing of one only moved in the list", () => {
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
		expect(linesOf(channelChange(channel(1n, 1), channel(2n, 1)))).toMatchObject({
			Permissions: "<@&a> ✅ kick members ↩️ create instant invite",
		});
	});

	it("says what a role can now do, and can no longer", () => {
		const role = (permission: bigint) =>
			({
				id: "a",
				guild,
				name: "Mod",
				iconURL: () => null,
				hexColor: "#000000",
				permissions: new PermissionsBitField(permission),
			}) as never;

		expect(
			linesOf(roleChange(role(PermissionFlagsBits.KickMembers), role(PermissionFlagsBits.BanMembers))),
		).toMatchObject({ "Can now": "ban members", "Can no longer": "kick members" });
	});
});
