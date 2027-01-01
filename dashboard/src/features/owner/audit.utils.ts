import {
	ACTIVITY_KINDS,
	ACTIVITY_REASONS,
	type ActivityEntry,
	type ActivityKind,
	type ActivityOutcome,
	type ActivityReason,
	type ActivitySettings,
	type ActivitySurface,
} from "@testify/shared";
import { LayoutDashboard, type LucideIcon, MousePointerClick, ShieldCheck, Terminal } from "lucide-react";
import { type BadgeTone } from "@/components/primitives";
import { REFUSAL_LABELS } from "@/features/owner/usage/usage.utils";
import { type TranslationKey } from "@/i18n";

export const KIND_CHOICES = ["all", ...ACTIVITY_KINDS] as const;

export type KindChoice = (typeof KIND_CHOICES)[number];

export const KIND_LABELS: Record<KindChoice, TranslationKey> = {
	all: "owner.audit.kindAll",
	command: "owner.audit.kindCommand",
	component: "owner.audit.kindComponent",
	dashboard: "owner.audit.kindDashboard",
	console: "owner.audit.kindConsole",
};

export const KIND_ICONS: Record<ActivityKind, LucideIcon> = {
	command: Terminal,
	component: MousePointerClick,
	dashboard: LayoutDashboard,
	console: ShieldCheck,
};

export const OUTCOME_FILTERS = ["all", "ok", "failed", "refused"] as const;

export type OutcomeFilter = (typeof OUTCOME_FILTERS)[number];

export const OUTCOME_LABELS: Record<OutcomeFilter, TranslationKey> = {
	all: "owner.audit.outcomeAll",
	ok: "owner.audit.outcomeOk",
	failed: "owner.audit.outcomeFailed",
	refused: "owner.audit.outcomeRefused",
};

export const OUTCOME_TONES: Record<ActivityOutcome, BadgeTone> = {
	ok: "success",
	failed: "danger",
	refused: "warning",
};

export const SURFACE_LABELS: Record<ActivitySurface, TranslationKey> = {
	slash: "owner.audit.surfaceSlash",
	prefix: "owner.audit.surfacePrefix",
	menu: "owner.audit.surfaceMenu",
	button: "owner.audit.surfaceButton",
	form: "owner.audit.surfaceForm",
	select: "owner.audit.surfaceSelect",
	dashboard: "owner.audit.surfaceDashboard",
};

export function entryWhat(entry: ActivityEntry): string {
	return entry.surface === "slash" ? `/${entry.name}` : entry.name;
}

/** Where it happened, when it was not a server: a direct message, or the console itself. */
export function placeLabel(entry: ActivityEntry): TranslationKey | null {
	if (entry.guild !== null) return null;
	return entry.kind === "console" ? "owner.audit.inConsole" : "owner.audit.inDirectMessage";
}

/** An attachment link only when it is the web, since its address came from whoever sent the message. */
export function isWebLink(url: string): boolean {
	return /^https:\/\//i.test(url);
}

export const SWITCHES: readonly { key: keyof ActivitySettings; label: TranslationKey; hint: TranslationKey }[] = [
	{ key: "commands", label: "owner.audit.recordCommands", hint: "owner.audit.recordCommandsHint" },
	{ key: "components", label: "owner.audit.recordComponents", hint: "owner.audit.recordComponentsHint" },
	{ key: "dashboard", label: "owner.audit.recordDashboard", hint: "owner.audit.recordDashboardHint" },
	{ key: "directMessages", label: "owner.audit.recordDirectMessages", hint: "owner.audit.recordDirectMessagesHint" },
];

/** A refusal has the same words as in the usage tab. */
const REASON_LABELS: Record<ActivityReason, TranslationKey> = {
	...REFUSAL_LABELS,
	not_yours: "owner.audit.reasonNotYours",
	service_down: "owner.audit.reasonServiceDown",
	service_refused: "owner.audit.reasonServiceRefused",
	database_down: "owner.audit.reasonDatabaseDown",
	storage_full: "owner.audit.reasonStorageFull",
	setup: "owner.audit.reasonSetup",
	interaction_closed: "owner.audit.reasonInteractionClosed",
	unexpected: "owner.audit.reasonUnexpected",
};

const isReason = (reason: string): reason is ActivityReason => (ACTIVITY_REASONS as readonly string[]).includes(reason);

/** Null for a reason recorded by a later version, which then shows as it was stored. */
export const reasonLabel = (reason: string): TranslationKey | null => (isReason(reason) ? REASON_LABELS[reason] : null);
