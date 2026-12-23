import { z } from "zod";
import { snowflake } from "./schemas";

export const INVITE_LIMITS = {
	/** A join is kept this long, then MongoDB lets it go. */
	keepDays: 365,
	top: 10,
	recent: 20,
} as const;

export interface InviteSettings {
	enabled: boolean;
	logChannelId: string | null;
	/** False when the bot lacks Manage Server, without which Discord will not list a server's invites. */
	canRead: boolean;
	canSend: boolean;
}

export const inviteSettingsPatch = z
	.object({ enabled: z.boolean().optional(), logChannelId: snowflake.nullable().optional() })
	.refine((patch) => Object.values(patch).some((value) => value !== undefined), "nothing to change");

export type InviteSettingsPatch = z.infer<typeof inviteSettingsPatch>;

/** How many members somebody's invites brought in, and how many of them are still here. */
interface InviterStanding {
	userId: string;
	name: string;
	joins: number;
	left: number;
}

/** How one member joined; `code` and the inviter are null when it could not be told. */
export interface InviteJoin {
	memberId: string;
	memberName: string;
	inviterId: string | null;
	inviterName: string | null;
	code: string | null;
	vanity: boolean;
	joinedAt: string;
	leftAt: string | null;
}

export interface InviteOverview {
	settings: InviteSettings;
	top: InviterStanding[];
	recent: InviteJoin[];
}

/** What an invite looked like when last seen: how often it had been used and whose it is. */
export interface InviteSnapshot {
	uses: number;
	inviterId: string | null;
	inviterName: string | null;
}

/** How many more times each invite was used between two looks at a server's list. */
export function newUses(
	before: ReadonlyMap<string, InviteSnapshot>,
	after: ReadonlyMap<string, InviteSnapshot>,
): Map<string, number> {
	const uses = new Map<string, number>();
	for (const [code, invite] of after) {
		const more = invite.uses - (before.get(code)?.uses ?? 0);
		if (more > 0) uses.set(code, more);
	}
	if (uses.size > 0) return uses;

	// An invite that reached its last use is deleted by Discord, so it shows only as missing.
	return new Map([...before.keys()].filter((code) => !after.has(code)).map((code) => [code, 1]));
}
