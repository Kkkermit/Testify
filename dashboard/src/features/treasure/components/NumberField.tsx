import { Field, fieldProblem, NumberInput } from "@/components/form";
import { outOfRange } from "@/features/treasure/treasure.utils";

export function NumberField({
	id,
	label,
	value,
	min,
	max,
	hint,
	onChange,
}: {
	id: string;
	label: string;
	value: number;
	min: number;
	max: number;
	hint?: string;
	onChange: (value: number) => void;
}): React.JSX.Element {
	return (
		<Field label={label} htmlFor={id} {...(hint === undefined ? {} : { hint })}>
			<NumberInput
				id={id}
				min={min}
				max={max}
				value={value}
				onChange={onChange}
				{...fieldProblem("treasure", outOfRange(value, min, max))}
				className="max-w-40"
			/>
		</Field>
	);
}
