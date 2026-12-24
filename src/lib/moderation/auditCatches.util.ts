import { DAY_MS, SECOND_MS } from "@config/constants";
import { type AuditAct } from "@lib/moderation/auditActs.util";
import { type AuditEntry } from "@lib/moderation/auditPost.util";
import { type AuditEvent, HONEYPOT_LIMITS } from "@testify/shared";

/** A honeypot's catch has a post of its own, so what it sets off is not posted beside it. */

interface Catch {
	userId: string;
	/** False when somebody else's ban stood or Discord refused this one, and then every post goes up as usual. */
	wentThrough: Promise<boolean>;
	until: number;
	told: Set<AuditEvent>;
}

/** How long after the unban Discord may still be sending what the ban did. */
const AFTERMATH_MS = 5 * SECOND_MS;

/** What one ban does once, so a second within seconds is somebody else's. */
const ONCE: readonly AuditEvent[] = ["memberLeave", "banAdd", "banRemove"];

const servers = new Map<string, Catch[]>();

interface WayBack {
	guildId: string;
	code: Promise<string | null>;
	until: number;
}

const MOST_WAYS_BACK = 1_000;

/** A day more than one lasts, for Discord to say it has ended. */
const WAY_BACK_KNOWN_MS = (HONEYPOT_LIMITS.inviteDays + 1) * DAY_MS;

let waysBack: WayBack[] = [];

export function clearAuditCatches(): void {
	servers.clear();
	waysBack = [];
}

/** Called as the honeypot asks for the invite, since Discord can announce one before it answers with it. */
export function expectWayBack(guildId: string, making: Promise<{ code: string } | null>): void {
	const now = Date.now();
	const known = waysBack.filter(({ until }) => now <= until);
	const code = making.then((invite) => invite?.code ?? null);
	waysBack = [...known, { guildId, code, until: now + WAY_BACK_KNOWN_MS }].slice(-MOST_WAYS_BACK);
}

/** Whether an entry is about one of those invites, whose code is only for the person it was sent to. */
export async function isWayBack(
	guildId: string,
	{ inviteCode }: AuditEntry,
	act: AuditAct | null,
	botId: string | undefined,
): Promise<boolean> {
	if (inviteCode === undefined || (act !== null && act.by?.id !== botId)) return false;
	const codes = await Promise.all(waysBack.filter((way) => way.guildId === guildId).map(({ code }) => code));
	return codes.includes(inviteCode);
}

/** Called as the ban is asked for, so that nothing it sets off can arrive first. */
export function expectCatch(guildId: string, userId: string, wentThrough: Promise<boolean>): void {
	const caught: Catch = { userId, wentThrough, until: Infinity, told: new Set() };
	servers.set(guildId, [...(servers.get(guildId) ?? []), caught]);
	void wentThrough.then(() => {
		caught.until = Date.now() + AFTERMATH_MS;
	});
}

/** The catch an entry would tell again, or null. */
export function catchBehind(guildId: string, { event, person, writers }: AuditEntry): Catch | null {
	const now = Date.now();
	for (const [id, catches] of servers) {
		const recent = catches.filter(({ until }) => now <= until);
		if (recent.length === 0) servers.delete(id);
		else servers.set(id, recent);
	}

	const about = event === "messageDelete" || ONCE.includes(event) ? (writers ?? [person?.id]) : [];
	const [userId, ...others] = about;
	if (userId === undefined || others.length > 0) return null;
	return servers.get(guildId)?.findLast((caught) => caught.userId === userId) ?? null;
}

/** Whether the catch did it. Clearing messages is no act of the ban's own, so one Discord names was somebody else's. */
export async function toldByCatch(
	caught: Catch,
	event: AuditEvent,
	act: AuditAct | null,
	botId: string | undefined,
): Promise<boolean> {
	if (act !== null && (event === "messageDelete" || act.by?.id !== botId)) return false;
	if (!(await caught.wentThrough) || caught.told.has(event)) return false;
	if (ONCE.includes(event)) caught.told.add(event);
	return true;
}
