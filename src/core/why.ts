import { allOf, durationIn } from "@core/language";
import { humanisePermission, titleCase } from "@lib/format/format.util";
import { type ActivityReason } from "@testify/shared";

/** Why something was refused or failed, for the audit trail and the command log: in English, whatever the reader was told. */
export interface Why {
	/** Null when a feature refused in its own words, which are then the detail. */
	reason: ActivityReason | null;
	/** What the reason leaves out, such as which permission was missing. */
	detail: string | null;
	/** Set for an unexpected failure alone, which is what finds it in the log. */
	reference: string | null;
}

export function because(reason: ActivityReason | null, detail: string | null = null): Why {
	return { reason, detail, reference: null };
}

/** Where Discord's own name for a permission is not its flag's words. */
const OFFICIAL_NAMES: Partial<Record<string, string>> = {
	"manage guild": "Manage Server",
	"manage guild expressions": "Manage Expressions",
	"create guild expressions": "Create Expressions",
	"moderate members": "Timeout Members",
	"view channel": "View Channels",
	"send polls": "Create Polls",
};

/** Discord names one permission under two flags, so each is listed once. */
export function needsPermissions(flags: readonly string[], channel?: { name: string }): string {
	const words = [...new Set(flags.map(humanisePermission))];
	const names = words.map((name) => OFFICIAL_NAMES[name] ?? titleCase(name));
	return `Needs ${allOf("en", names)}${channel === undefined ? "" : ` in #${channel.name}`}.`;
}

export const timeLeft = (ms: number): string => `Time left: ${durationIn("en", ms)}.`;
