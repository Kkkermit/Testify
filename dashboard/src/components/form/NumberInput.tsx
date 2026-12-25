import { type ComponentProps, useState } from "react";
import { FIELD } from "@/components/form/fieldStyles";
import { cn } from "@/lib/cn";

/** A number box that can be emptied to type another: empty counts as 0, which it shows only once it is left. */
export function NumberInput({
	value,
	onChange,
	className,
	...input
}: Omit<ComponentProps<"input">, "value" | "onChange" | "onBlur" | "type"> & {
	value: number;
	onChange: (value: number) => void;
}): React.JSX.Element {
	const [emptied, setEmptied] = useState(false);

	return (
		<input
			{...input}
			type="number"
			inputMode="numeric"
			value={emptied && value === 0 ? "" : value}
			onChange={(event) => {
				setEmptied(event.target.value === "");
				onChange(Number(event.target.value));
			}}
			onBlur={() => {
				setEmptied(false);
			}}
			className={cn(FIELD, "tabular-nums", className)}
		/>
	);
}
