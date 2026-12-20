import { type BotFeature, isSuggested, type SupportCatalogueEntry, type SupportSearch } from "@testify/shared";
import { type LucideIcon } from "lucide-react";
import { allNavItems, navigationFor, type NavGroup } from "@/config/navigation";
import { type TranslationKey } from "@/i18n";

interface HelpArea {
	labelKey: TranslationKey;
	hintKey: TranslationKey | undefined;
	icon: LucideIcon;
}

const PLACEHOLDER_GUILD = { id: "0", name: "" };

export function helpAreas(isOwner: boolean, featuresOff?: ReadonlySet<BotFeature>): HelpArea[] {
	const groups: NavGroup[] = navigationFor({ guild: PLACEHOLDER_GUILD, isOwner, featuresOff });

	return allNavItems(groups).map((item) => ({
		labelKey: item.labelKey,
		hintKey: item.hintKey,
		icon: item.icon,
	}));
}

export function suggestionsFor(
	search: SupportSearch<SupportCatalogueEntry> | null,
	entries: readonly SupportCatalogueEntry[],
	typed: string,
	limit = 8,
): SupportCatalogueEntry[] {
	if (typed.trim() === "") return entries.filter((entry) => entry.featured).slice(0, limit);
	if (search === null) return [];

	return search
		.search(typed, { partial: true })
		.filter(isSuggested)
		.slice(0, limit)
		.map((hit) => hit.entry);
}
