import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { useLocation, useNavigate } from "react-router";
import { homePath, isLocale, type Locale } from "@/i18n";

/** What a move to a language's home carries: the English home's address names no language, so the move names it. */
export function homeVisit(locale: Locale): { language: Locale } {
	return { language: locale };
}

function pickedLanguage(state: unknown): Locale | null {
	if (typeof state !== "object" || state === null || !("language" in state)) return null;
	return isLocale(state.language) ? state.language : null;
}

/** Shows a home page in the language its address names, or in the one picked on the way to it. */
export function useLanguageHome(locale: Locale | undefined): void {
	const { i18n } = useTranslation();
	const state: unknown = useLocation().state;
	const wanted = locale ?? pickedLanguage(state);

	useEffect(() => {
		if (wanted !== null && i18n.resolvedLanguage !== wanted) void i18n.changeLanguage(wanted);
	}, [wanted, i18n]);
}

export function useGoToLanguageHome(): (locale: Locale) => void {
	const navigate = useNavigate();
	return (locale) => void navigate(homePath(locale), { state: homeVisit(locale) });
}
