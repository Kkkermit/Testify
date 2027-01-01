import { z } from "zod";
import { REFUSAL_REASONS } from "./analytics";
import { snowflake } from "./schemas";

/** The owner console's Audit tab: everything done with the bot and the dashboard, and the direct messages it was sent. */

/** A command or right-click action, a button, form or menu, a dashboard change, or an owner-console action. */
export const ACTIVITY_KINDS = ["command", "component", "dashboard", "console"] as const;

export type ActivityKind = (typeof ACTIVITY_KINDS)[number];

export const ACTIVITY_OUTCOMES = ["ok", "failed", "refused"] as const;

export type ActivityOutcome = (typeof ACTIVITY_OUTCOMES)[number];

export const ACTIVITY_SURFACES = ["slash", "prefix", "menu", "button", "form", "select", "dashboard"] as const;

export type ActivitySurface = (typeof ACTIVITY_SURFACES)[number];

/** Why something allowed still failed; apart from `REFUSAL_REASONS`, which is also what the usage figures count. */
export const FAILURE_REASONS = [
	"service_down",
	"service_refused",
	"database_down",
	"storage_full",
	"setup",
	"interaction_closed",
	"unexpected",
] as const;

export type FailureReason = (typeof FAILURE_REASONS)[number];

/** Why an entry was refused or failed: what stopped a command or a button, a press on somebody else's panel, or a failure. */
export const ACTIVITY_REASONS = [...REFUSAL_REASONS, "not_yours", ...FAILURE_REASONS] as const;

export type ActivityReason = (typeof ACTIVITY_REASONS)[number];

export const ACTIVITY_LIMITS = {
	/** Entries delete themselves after this many days. */
	keepDays: 30,
	perPage: 25,
	/** An option's value is cut to this; `/eval`'s code gets `maxCode`. */
	maxValue: 1_000,
	maxCode: 4_000,
	/** Why something was refused or failed is cut to this. */
	maxDetail: 500,
} as const;

export const DIRECT_MESSAGE_LIMITS = {
	/** A direct message is deleted this many days after it arrived. */
	keepDays: 90,
	perPage: 25,
	/** Discord's own limit on a message's text. */
	maxReply: 2_000,
} as const;

/** What somebody gave a command; a value the command never logs, such as `/ask`'s question, is null. */
export interface ActivityOption {
	name: string;
	value: string | null;
}

export interface ActivityEntry {
	id: string;
	at: string;
	kind: ActivityKind;
	/** An owner-only command, whoever ran it. */
	developer: boolean;
	outcome: ActivityOutcome;
	/** An `ActivityReason`; null when it worked, or when what the person was told in `detail` is the whole of it. */
	reason: string | null;
	/** In English: what `reason` leaves out, such as the permission that was missing, or what the person was told. */
	detail: string | null;
	/** What an unexpected failure is found by in the log, and what the person was given. */
	reference: string | null;
	actor: { id: string; tag: string };
	/** Null in a direct message and for an owner-console action; `name` is the bot's cache, so null once it left. */
	guild: { id: string; name: string | null } | null;
	channelId: string | null;
	surface: ActivitySurface | null;
	/** `ban`, `casino spin`, `roulette · bet` or a dashboard action such as `welcome.update`. */
	name: string;
	options: ActivityOption[];
	/** A dashboard or console change in words, as its Changes entry says it. */
	summary: string | null;
	durationMs: number | null;
}

export interface ActivityPage {
	entries: ActivityEntry[];
	/** Pass as `before` for the next page; null on the last. */
	next: string | null;
	keepDays: number;
}

const entryId = z.string().regex(/^[a-f0-9]{24}$/, "is not an entry");

const MAX_SEARCH = 100;

export const activityQuery = z.object({
	kind: z.enum(ACTIVITY_KINDS).optional(),
	outcome: z.enum(ACTIVITY_OUTCOMES).optional(),
	/** Owner-only commands alone, whatever their outcome. */
	developer: z.enum(["true"]).optional(),
	user: snowflake.optional(),
	guild: snowflake.optional(),
	/** Matched literally against the name, so `ban` finds `ban` and `softban`. */
	q: z.string().trim().max(MAX_SEARCH).optional(),
	before: entryId.optional(),
});

export type ActivityQuery = z.infer<typeof activityQuery>;

export interface ActivitySummary {
	/** The last day, counted from this moment. */
	since: string;
	total: number;
	byKind: Record<ActivityKind, number>;
	failed: number;
	refused: number;
	developer: number;
	directMessages: number;
}

/** Which kinds are recorded; owner-only commands and refused attempts at them are recorded whatever these say. */
export interface ActivitySettings {
	commands: boolean;
	components: boolean;
	dashboard: boolean;
	directMessages: boolean;
}

export const ACTIVITY_DEFAULTS: Readonly<ActivitySettings> = Object.freeze({
	commands: true,
	components: true,
	dashboard: true,
	directMessages: true,
});

export const activitySettingsPatch = z
	.object({
		commands: z.boolean(),
		components: z.boolean(),
		dashboard: z.boolean(),
		directMessages: z.boolean(),
	})
	.partial()
	.refine((patch) => Object.keys(patch).length > 0, "must change something");

export type ActivitySettingsPatch = z.infer<typeof activitySettingsPatch>;

export interface DirectMessageEntry {
	id: string;
	at: string;
	author: { id: string; tag: string | null; avatarUrl: string | null };
	content: string;
	attachmentUrls: string[];
}

export interface DirectMessagePage {
	messages: DirectMessageEntry[];
	next: string | null;
	keepDays: number;
	/** False while the owner has switched recording direct messages off. */
	recording: boolean;
}

export const directMessageQuery = z.object({
	user: snowflake.optional(),
	before: entryId.optional(),
});

export const directMessageParams = z.object({ id: entryId });

export const directMessageReply = z.object({
	content: z.string().trim().min(1, "must say something").max(DIRECT_MESSAGE_LIMITS.maxReply),
});
