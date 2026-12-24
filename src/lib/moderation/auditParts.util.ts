import { type PartialUser, SnowflakeUtil, type User } from "discord.js";
import {
	discordMoment,
	formatDurationLong,
	inlineCode,
	mentionWithName,
	oneLine,
	truncate,
} from "@lib/format/format.util";
import { type AuditEntry, type AuditLine, type AuditPerson, NAME_LENGTH } from "@lib/moderation/auditPost.util";

/** The pieces audit log posts are written from, so a name or a change reads the same in all of them. */

type Shown = string | number | boolean | null | undefined;

const MOST_LISTED = 15;
const LIST_LENGTH = 600;
const VALUE_LENGTH = 200;

export function line(label: string, value: string | null): AuditLine[] {
	return value === null ? [] : [{ label, value }];
}

function shown(value: Shown): string {
	if (typeof value === "boolean") return value ? "Yes" : "No";
	return value === null || value === undefined || value === "" ? "None" : oneLine(String(value), VALUE_LENGTH);
}

export function changed(rows: Record<string, [before: Shown, after: Shown]>): AuditLine[] {
	return Object.entries(rows)
		.filter(([, [before, after]]) => (before ?? "") !== (after ?? ""))
		.map(([label, [before, after]]) => ({ label, value: `${shown(before)} → ${shown(after)}` }));
}

/** For what is a mention or a time already, which must not be escaped. */
export function moved(label: string, before: string | null, after: string | null): AuditLine[] {
	return before === after ? [] : [{ label, value: `${before ?? "None"} → ${after ?? "None"}` }];
}

/** As many as read well on one line, then how many more there are. */
export function listed(label: string, items: string[]): AuditLine[] {
	const kept: string[] = [];
	for (const item of items.slice(0, MOST_LISTED)) {
		if (kept.join(", ").length + item.length > LIST_LENGTH) break;
		kept.push(item);
	}
	if (kept.length === 0) return [];

	const more = items.length - kept.length;
	return [{ label, value: `${kept.join(", ")}${more > 0 ? ` and ${String(more)} more` : ""}` }];
}

export function named(name: string): string {
	return inlineCode(truncate(name, NAME_LENGTH));
}

export function personText(user: User | PartialUser): string {
	return user.username === null ? `<@${user.id}>` : mentionWithName(user.id, user.username);
}

/** Their picture, their buttons and their page on the dashboard. */
export function aboutPerson(
	user: User | PartialUser,
	is: AuditPerson["is"],
): Required<Pick<AuditEntry, "thumbnail" | "person" | "screen">> {
	return {
		thumbnail: { url: user.displayAvatarURL(), alt: `The avatar of ${user.username ?? user.id}` },
		person: { id: user.id, bot: user.bot === true, is },
		screen: `/members/${user.id}`,
	};
}

/** When the thing with this id was made, which every id Discord gives says. */
export function madeAt(id: string): string {
	return discordMoment(SnowflakeUtil.timestampFrom(id));
}

/** The two largest parts, as "3 months" is what somebody wants to know rather than the seconds after it. */
export function roughly(ms: number): string {
	return formatDurationLong(ms).split(", ").slice(0, 2).join(", ");
}
