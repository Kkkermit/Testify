import { useTranslation } from "react-i18next";
import { Field } from "@/components/form/Field";
import { fieldProblem } from "@/components/form/fieldProblem";
import { FIELD } from "@/components/form/fieldStyles";
import { Warning } from "@/components/form/Warning";
import { useDraft } from "@/hooks/useDraft";
import { cn } from "@/lib/cn";
import { formatNumber } from "@/lib/intl";
import { numberIn } from "@/lib/numberIn";

/** A whole number saved when the box is left; one out of range says so and is not sent. */
export function SavedNumberField({
	id,
	label,
	hint,
	stored,
	min,
	max,
	onSave,
}: {
	id: string;
	label: string;
	hint: string;
	stored: number;
	min: number;
	max: number;
	onSave: (value: number) => void;
}): React.JSX.Element {
	const { t } = useTranslation();
	const [text, setText] = useDraft(String(stored));
	const value = numberIn(text, min, max);

	return (
		<Field label={label} htmlFor={id} hint={hint}>
			<input
				id={id}
				inputMode="numeric"
				value={text}
				{...fieldProblem(id, value === null)}
				onChange={(event) => {
					setText(event.target.value);
				}}
				onBlur={() => {
					if (value !== null && value !== stored) onSave(value);
				}}
				className={cn(FIELD, "max-w-40 font-mono tabular-nums")}
			/>
			{value === null && (
				<Warning id={`${id}-problem`}>
					{t("common.outOfRange", { min: formatNumber(min), max: formatNumber(max) })}
				</Warning>
			)}
		</Field>
	);
}
