import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { currentBotName } from "@/i18n";
import { titleOf } from "@/lib/title";

export function pageTitle(title: string, context?: string, bot = currentBotName()): string {
	return titleOf(title, context, bot);
}

export function usePageTitle(title: string, context?: string): void {
	useTranslation();
	const bot = currentBotName();

	useEffect(() => {
		document.title = pageTitle(title, context, bot);
	}, [title, context, bot]);
}
