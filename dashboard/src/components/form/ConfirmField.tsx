import { Field } from "@/components/form/Field";
import { FIELD } from "@/components/form/fieldStyles";

/** The name typed back before a destructive action, which the server compares again. */
export function ConfirmField({
	id,
	label,
	hint,
	value,
	autoFocus = false,
	onChange,
}: {
	id: string;
	label: string;
	hint: string;
	value: string;
	autoFocus?: boolean;
	onChange: (value: string) => void;
}): React.JSX.Element {
	return (
		<Field label={label} hint={hint} htmlFor={id}>
			<input
				id={id}
				className={FIELD}
				value={value}
				autoComplete="off"
				autoFocus={autoFocus}
				onChange={(event) => {
					onChange(event.target.value);
				}}
			/>
		</Field>
	);
}
