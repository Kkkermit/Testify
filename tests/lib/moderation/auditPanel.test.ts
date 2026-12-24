import { MessageFlags } from "discord.js";
import { parseCustomId } from "@core/button";
import {
	auditEventPanel,
	auditGroupPanel,
	auditOffPanel,
	auditPanel,
	auditTestNote,
} from "@lib/moderation/auditPanel.util";
import {
	AUDIT_EVENTS,
	AUDIT_GROUPS,
	auditEventsIn,
	type AuditLogConfigResponse,
	type AuditScope,
} from "@testify/shared";
import { componentCountOf, duplicateIds, idsOf, textOf } from "@tests/helpers/containers";

const OWNER = "100000000000000001";
const MAIN = "200000000000000001";
const JOINS = "200000000000000002";

const view = { ownerId: OWNER, language: "en" as const, hint: "You can also set this up in a browser: https://x" };

const state = (more: Partial<AuditLogConfigResponse> = {}): AuditLogConfigResponse => ({
	enabled: true,
	channelId: MAIN,
	events: [...AUDIT_EVENTS],
	all: true,
	routes: [],
	problems: [],
	namesActor: true,
	...more,
});

/** Every scope with a channel of its own, every one of them broken: as much as a server can put on the screen. */
const scopes: AuditScope[] = [...AUDIT_GROUPS, ...AUDIT_EVENTS];
const routes = scopes.map((scope, at) => ({ scope, channelId: String(200000000000000100n + BigInt(at)) }));
const fullest = state({
	routes,
	namesActor: false,
	problems: [MAIN, ...routes.map(({ channelId }) => channelId)].map((channelId) => ({
		channelId,
		gone: false,
		missing: ["ViewChannel", "SendMessages", "EmbedLinks"],
	})),
});
const note = auditTestNote({
	results: [MAIN, ...routes.map(({ channelId }) => channelId)].map((channelId) => ({
		channelId,
		delivered: false,
		reason: "I need these permissions: `view channel`, `send messages`, `embed links`",
	})),
});

describe("the audit panel", () => {
	it("is a message Discord takes, on every screen and however much there is to say", () => {
		const screens = [
			auditPanel(state({ enabled: false, channelId: null }), view),
			auditPanel(state(), view),
			auditPanel(fullest, { ...view, note }),
			auditOffPanel(fullest, view),
			...AUDIT_GROUPS.map((group) => auditGroupPanel(fullest, group, { ...view, note: "✅ Saved." })),
			...AUDIT_EVENTS.map((event) => auditEventPanel(fullest, event, view)),
		];

		for (const screen of screens) {
			expect(screen.flags).toBe(MessageFlags.IsComponentsV2);
			expect(componentCountOf(screen)).toBeLessThanOrEqual(40);
			expect(textOf(screen).length).toBeLessThanOrEqual(4_000);
			expect(duplicateIds(screen)).toEqual([]);
			for (const id of idsOf(screen)) expect(parseCustomId(id).args.at(-1)).toBe(OWNER);
		}
	});

	it("says of each group where it goes, how many are on, and which event goes elsewhere", () => {
		const events = AUDIT_EVENTS.filter((event) => event !== "banAdd" && !auditEventsIn("Roles").includes(event));
		const text = textOf(
			auditPanel(state({ events, routes: [{ scope: "memberJoin", channelId: JOINS }], all: false }), view),
		);

		expect(text).toMatch(new RegExp(`Members\\*\\* in <#${MAIN}>\\n-# 5 of 6 on\\n-# Member joined in <#${JOINS}>`));
		expect(text).toMatch(/Roles\*\* in <#\d+>\n-# All off/);
		expect(text).toMatch(/Server\*\* in <#\d+>\n-# All on/);
	});

	it("warns about a deleted channel, one the bot cannot post in, and not being told who did things", () => {
		const text = textOf(
			auditPanel(
				state({
					routes: [{ scope: "Members", channelId: JOINS }],
					problems: [
						{ channelId: MAIN, gone: false, missing: ["SendMessages"] },
						{ channelId: JOINS, gone: true, missing: [] },
					],
					namesActor: false,
				}),
				view,
			),
		);

		expect(text).toContain(`I need these permissions in <#${MAIN}>: \`send messages\``);
		expect(text).toContain("The channel for Members has been deleted");
		expect(text).toContain("view audit log");
	});

	it("draws the off screen from any screen once the log is off", () => {
		const off = state({ enabled: false, channelId: null });

		for (const screen of [auditGroupPanel(off, "Members", view), auditEventPanel(off, "banAdd", view)]) {
			expect(textOf(screen)).toContain("This is off");
		}
	});
});
