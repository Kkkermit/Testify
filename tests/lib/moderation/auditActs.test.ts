import { AuditLogEvent, type Guild, PermissionFlagsBits, PermissionsBitField } from "discord.js";
import { ACT_WAIT_MS, actFor, type AuditSource, rememberAct } from "@lib/moderation/auditActs.util";

const AUTHOR = "100000000000000001";
const MANDY = "100000000000000002";
const ADAM = "100000000000000003";
const CHANNEL = "400000000000000001";

let servers = 0;
const guildOf = (...held: bigint[]): Guild => {
	servers += 1;
	return {
		id: `90000000000000000${String(servers)}`,
		members: { me: { permissions: new PermissionsBitField(held) } },
	} as unknown as Guild;
};
const server = (): Guild => guildOf(PermissionFlagsBits.ViewAuditLog);

/** Seen long enough ago that only a moment of the wait is left, so a test that waits it out is quick. */
const moments = (left = 60): number => Date.now() - ACT_WAIT_MS + left;

function entry(action: AuditLogEvent, executorId: string, more: Record<string, unknown> = {}): never {
	return { action, executorId, targetId: AUTHOR, reason: null, changes: [], extra: null, ...more } as never;
}

const KICKED: AuditSource = { actions: [AuditLogEvent.MemberKick], targetId: AUTHOR };
const DELETED: AuditSource = { actions: [AuditLogEvent.MessageDelete], targetId: AUTHOR, channelId: CHANNEL };
const deletion = (by: string): never => entry(AuditLogEvent.MessageDelete, by, { extra: { channel: { id: CHANNEL } } });

describe("who did something", () => {
	it("is found whether Discord's entry came before the change or a moment after it", async () => {
		const early = server();
		rememberAct(early.id, entry(AuditLogEvent.MemberKick, MANDY, { reason: "spam" }));
		expect(await actFor(early, "memberLeave", KICKED, Date.now())).toMatchObject({ by: { id: MANDY }, reason: "spam" });

		const late = server();
		const waiting = actFor(late, "memberLeave", KICKED, Date.now());
		rememberAct(late.id, entry(AuditLogEvent.MemberKick, ADAM));
		expect(await waiting).toMatchObject({ by: { id: ADAM } });
	});

	it("is not taken from another server, another person, an old entry, or without View Audit Log", async () => {
		const here = server();
		rememberAct(server().id, entry(AuditLogEvent.MemberKick, MANDY));
		rememberAct(here.id, entry(AuditLogEvent.MemberKick, MANDY, { targetId: ADAM }));
		expect(await actFor(here, "memberLeave", KICKED, moments())).toBeNull();

		const blind = guildOf();
		rememberAct(blind.id, entry(AuditLogEvent.MemberKick, MANDY));
		expect(await actFor(blind, "memberLeave", KICKED, Date.now())).toBeNull();

		rememberAct(here.id, entry(AuditLogEvent.MemberKick, MANDY));
		expect(await actFor(here, "memberLeave", KICKED, Date.now() - 2 * ACT_WAIT_MS)).toBeNull();
	});

	it("explains a ban and the leaving it caused with one entry, and never two of the same kind", async () => {
		const guild = server();
		const banned: AuditSource = { actions: [AuditLogEvent.MemberBanAdd], targetId: AUTHOR };
		rememberAct(guild.id, entry(AuditLogEvent.MemberBanAdd, MANDY));

		expect(await actFor(guild, "banAdd", banned, Date.now())).not.toBeNull();
		expect(await actFor(guild, "memberLeave", banned, Date.now())).not.toBeNull();
		expect(await actFor(guild, "banAdd", banned, moments())).toBeNull();
	});

	it("is nobody when two people could have been the one", async () => {
		const guild = server();
		rememberAct(guild.id, entry(AuditLogEvent.MemberKick, MANDY));
		rememberAct(guild.id, entry(AuditLogEvent.MemberKick, ADAM));

		expect(await actFor(guild, "memberLeave", KICKED, Date.now())).toBeNull();
	});
});

/** Discord writes nothing when somebody deletes their own message, so any doubt has to name nobody. */
describe("who deleted a message", () => {
	it("is named when one message and one entry fit each other", async () => {
		const guild = server();
		const waiting = actFor(guild, "messageDelete", DELETED, moments());
		rememberAct(guild.id, deletion(MANDY));

		expect(await waiting).toMatchObject({ by: { id: MANDY } });
	});

	it("is nobody when two of the author's messages went, or one whose author the bot never knew", async () => {
		for (const other of [DELETED, { ...DELETED, targetId: null }]) {
			const guild = server();
			const both = [DELETED, other].map((source) => actFor(guild, "messageDelete", source, moments()));
			rememberAct(guild.id, deletion(MANDY));

			expect(await Promise.all(both)).toEqual([null, null]);
		}
	});
});
