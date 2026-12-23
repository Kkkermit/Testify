import { useTranslation } from "react-i18next";

export function SkipLink({ to, inert = false }: { to: string; inert?: boolean }): React.JSX.Element {
	const { t } = useTranslation();

	return (
		<a
			href={`#${to}`}
			inert={inert}
			className="bg-primary text-primary-foreground sr-only rounded-chip px-3 py-2 focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50"
		>
			{t("nav.skipToContent")}
		</a>
	);
}
