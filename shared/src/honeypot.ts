import { z } from "zod";
import { snowflake } from "./schemas";
import { plainText } from "./text";

/** Who may post in the honeypot, least powerful first: choosing one lets through whoever holds it or any after it. */
export const HONEYPOT_EXEMPT = [
	"ManageMessages",
	"ModerateMembers",
	"KickMembers",
	"BanMembers",
	"ManageGuild",
	"Administrator",
] as const;

export type HoneypotExempt = (typeof HONEYPOT_EXEMPT)[number];

/** How far back a softban deletes what somebody posted anywhere in the server; seven days is Discord's most. */
export const HONEYPOT_CLEANUP_HOURS = [1, 6, 24, 72, 168] as const;

export type HoneypotCleanup = (typeof HONEYPOT_CLEANUP_HOURS)[number];

export const HONEYPOT_LIMITS = {
	maxMessage: 1_000,
	/** How long the invite back lasts, which is Discord's longest for one that ends. */
	inviteDays: 7,
	/** A channel this many different members posted in over the last day is one people talk in, so it is refused. */
	busyPosters: 3,
	busyHours: 24,
} as const;

/** Above the warning whatever it says, so nobody can reword the trap into looking like an ordinary channel. */
export const HONEYPOT_HEADING = "## 🚫 Do not post in this channel";

export const DEFAULT_HONEYPOT_MESSAGE =
	"This channel is a trap for spam bots and hacked accounts. **Anybody who posts here is removed from the server straight away**, and their recent messages are deleted.\n\nThere is nothing to see or do here, so please talk in another channel.";

export const DEFAULT_HONEYPOT = {
	enabled: false,
	channelId: null,
	exemptPermission: "ModerateMembers",
	cleanupHours: 24,
	message: DEFAULT_HONEYPOT_MESSAGE,
} as const;

export interface HoneypotSettings {
	enabled: boolean;
	channelId: string | null;
	exemptPermission: HoneypotExempt;
	cleanupHours: HoneypotCleanup;
	message: string;
}

export interface HoneypotOverview extends HoneypotSettings {
	/** How many people it has softbanned, and when it last did. */
	caught: number;
	lastCaughtAt: string | null;
	/** Without the first it removes nobody, without the second the note has no way back, without the third there is no warning. */
	canBan: boolean;
	canInvite: boolean;
	canPost: boolean;
	/** False when @everyone cannot see or cannot post in the channel, so nobody could ever fall for it. */
	isOpen: boolean;
	/** Whether the warning is still in the channel; false once somebody deletes it. */
	warningPosted: boolean;
	/** Another feature working in the trap channel. While there is one, nobody is removed for posting there. */
	usedBy: { key: string; label: string } | null;
	/** True while the audit log is on without the event that tells a catch in one post. */
	catchHasNoPost: boolean;
}

export type HoneypotState = "none" | "gone" | "off" | "used" | "stuck" | "oneWay" | "set";

/** What posting in the trap does now, with whatever stops it outranking what it would do. */
export function honeypotState(
	trap: Pick<HoneypotOverview, "enabled" | "channelId" | "canBan" | "canInvite" | "isOpen" | "usedBy">,
	channelGone: boolean,
): HoneypotState {
	if (trap.channelId === null) return "none";
	if (channelGone) return "gone";
	if (!trap.enabled) return "off";
	if (trap.usedBy !== null) return "used";
	if (!trap.canBan || !trap.isOpen) return "stuck";
	return trap.canInvite ? "set" : "oneWay";
}

export function isHoneypotExempt(value: string): value is HoneypotExempt {
	return (HONEYPOT_EXEMPT as readonly string[]).includes(value);
}

/** The chosen permission and every more powerful one, any of which lets somebody post there. */
export function honeypotExemptions(chosen: HoneypotExempt): HoneypotExempt[] {
	return HONEYPOT_EXEMPT.slice(HONEYPOT_EXEMPT.indexOf(chosen));
}

export const honeypotPatch = z
	.object({
		enabled: z.boolean().optional(),
		channelId: snowflake.nullable().optional(),
		exemptPermission: z.enum(HONEYPOT_EXEMPT).optional(),
		cleanupHours: z.literal(HONEYPOT_CLEANUP_HOURS).optional(),
		/** Blank puts the usual warning back. */
		message: plainText(0, HONEYPOT_LIMITS.maxMessage).optional(),
	})
	.refine((patch) => Object.values(patch).some((value) => value !== undefined), "nothing to change");

export type HoneypotPatch = z.infer<typeof honeypotPatch>;
