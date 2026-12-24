import { HONEYPOT_EXEMPT, honeypotExemptions, type HoneypotExempt } from "@testify/shared";
import { useTranslation } from "react-i18next";
import { Field, SELECT } from "@/components/form";
import { Badge } from "@/components/primitives";
import { permissionLabel } from "@/features/commands/permissions.labels";
import { oneOf } from "@/lib/oneOf";

export function ExemptField({
	value,
	onChange,
}: {
	value: HoneypotExempt;
	onChange: (permission: HoneypotExempt) => void;
}): React.JSX.Element {
	const { t } = useTranslation();

	return (
		<Field label={t("honeypot.exempt")} hint={t("honeypot.exemptHint")} htmlFor="honeypot-exempt">
			<select
				id="honeypot-exempt"
				className={SELECT}
				value={value}
				onChange={(event) => {
					onChange(oneOf(HONEYPOT_EXEMPT, event.target.value, value));
				}}
			>
				{HONEYPOT_EXEMPT.map((option) => {
					const permission = permissionLabel(option, t);
					return (
						<option key={option} value={option}>
							{option === "Administrator" ? permission : t("honeypot.andAbove", { permission })}
						</option>
					);
				})}
			</select>
			<ul aria-label={t("honeypot.exemptList")} className="flex flex-wrap gap-2">
				{honeypotExemptions(value).map((permission) => (
					<li key={permission}>
						<Badge>{permissionLabel(permission, t)}</Badge>
					</li>
				))}
			</ul>
		</Field>
	);
}
