import { type RunOutcome, type RunRow, type RunsFilters } from "@testify/shared";
import { type BadgeTone } from "@/components/primitives/Badge";
import { isSnowflake } from "@/features/owner/owner.utils";
import { type TranslationKey } from "@/i18n";

/** Only an exact id looks a person up: nothing here searches by name or by part of an id. */
export function idFromLookup(text: string): string | null {
	const trimmed = text.trim();
	return isSnowflake(trimmed) ? trimmed : null;
}

export const OUTCOME_CHOICES = ["all", "failed", "ok"] as const;

type OutcomeChoice = (typeof OUTCOME_CHOICES)[number];

export const OUTCOME_CHOICE_LABELS: Record<OutcomeChoice, TranslationKey> = {
	all: "owner.runs.outcomeAll",
	failed: "owner.runs.outcomeFailed",
	ok: "owner.runs.outcomeOk",
};

export const choiceOf = (filters: RunsFilters): OutcomeChoice =>
	filters.outcome === "ok" ? "ok" : filters.outcome === undefined ? "all" : "failed";

/** A filter left out is no filter, so clearing one removes its key rather than sending it empty. */
export function narrowed<Filters extends object>(
	filters: Filters,
	change: Partial<Record<keyof Filters, string | null>>,
): Filters {
	const next: Record<string, string> = {};
	for (const [key, value] of Object.entries({ ...filters, ...change })) {
		if (typeof value === "string" && value !== "") next[key] = value;
	}
	return next as Filters;
}

export const OUTCOME_LABELS: Record<RunOutcome, TranslationKey> = {
	ok: "owner.runs.ok",
	error: "owner.runs.error",
	timeout: "owner.runs.timeout",
	no_response: "owner.runs.noResponse",
};

export const OUTCOME_TONES: Record<RunOutcome, BadgeTone> = {
	ok: "success",
	error: "danger",
	timeout: "warning",
	no_response: "danger",
};

const KIND_LABELS: Record<string, TranslationKey> = {
	chat_input: "owner.audit.surfaceSlash",
	message_command: "owner.audit.surfacePrefix",
	user_context: "owner.runs.kindMember",
	message_context: "owner.runs.kindMessage",
	button: "owner.audit.surfaceButton",
	select: "owner.audit.surfaceSelect",
	modal_submit: "owner.audit.surfaceForm",
};

/** The kind Discord gave the run, worded, or null for one this list has no name for. */
export const kindLabel = (kind: string): TranslationKey | null => KIND_LABELS[kind] ?? null;

/** What was run, as somebody would type it: a command with its subcommand, or a component's handler. */
export function runWhat(row: Pick<RunRow, "command" | "sub" | "handler">): string | null {
	if (row.command !== null) return row.sub === null ? `/${row.command}` : `/${row.command} ${row.sub}`;
	return row.handler;
}

/** A failure is found in the logs by its server's id; one outside any server has no link, since a person's id never goes in an address. */
export function logsFor(row: Pick<RunRow, "outcome" | "guildId">): string | null {
	if (row.outcome !== "error" || row.guildId === null) return null;
	return `/owner?${new URLSearchParams({ tab: "logs", level: "error", q: row.guildId }).toString()}`;
}

interface RunsIn {
	guildId: string;
	name: string;
}

/** History state is whatever was last written to it, so only a server id and a name are taken from it. */
export function runsInFrom(state: unknown): RunsIn | null {
	if (typeof state !== "object" || state === null || !("runsIn" in state)) return null;
	const given: unknown = state.runsIn;
	if (typeof given !== "object" || given === null || !("guildId" in given) || !("name" in given)) return null;
	const { guildId, name } = given;
	if (typeof guildId !== "string" || !isSnowflake(guildId) || typeof name !== "string") return null;
	return { guildId, name: name.slice(0, 100) };
}
