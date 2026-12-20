import { Languages } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { INLINE_TARGET } from "@/components/primitives/targetStyles";
import { homeVisit } from "@/features/site/useLanguageHome";
import { homePath, isLocale, type Locale, LOCALE_NAMES, LOCALES } from "@/i18n";
import { cn } from "@/lib/cn";

/** Every language's home as a plain link, so a crawler finds each version from any of them. */
export function LanguageLinks(): React.JSX.Element {
	const { t, i18n } = useTranslation();
	const active: Locale = isLocale(i18n.resolvedLanguage) ? i18n.resolvedLanguage : "en";

	return (
		<nav aria-label={t("appearance.language")} className="flex items-start gap-3 pb-10">
			{/* As tall as a link, so the icon stays beside the first row when the list wraps on a phone. */}
			<span className="flex h-6 shrink-0 items-center">
				<Languages size={16} aria-hidden="true" className="text-muted-foreground" />
			</span>
			<ul className="flex flex-wrap gap-x-4 gap-y-2">
				{LOCALES.map((locale) => (
					<li key={locale}>
						<Link
							to={homePath(locale)}
							state={homeVisit(locale)}
							hrefLang={locale}
							lang={locale}
							aria-current={locale === active ? "true" : undefined}
							className={cn(
								INLINE_TARGET,
								"rounded-chip text-sm transition-colors duration-150",
								"focus-visible:outline-ring focus-visible:outline-2 focus-visible:outline-offset-2",
								locale === active ? "text-foreground font-medium" : "text-muted-foreground hover:text-foreground",
							)}
						>
							{LOCALE_NAMES[locale]}
						</Link>
					</li>
				))}
			</ul>
		</nav>
	);
}
