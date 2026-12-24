import { useEffect, useRef } from "react";
import { Refusal } from "@/components/form";

/** Brought into view, because Save is at the top of the page and the refused channel can be well below it. */
export function RefusedChannel({ error }: { error: Error }): React.JSX.Element {
	const box = useRef<HTMLSpanElement>(null);

	useEffect(() => {
		box.current?.scrollIntoView({ block: "nearest" });
	}, [error]);

	return (
		<span ref={box} className="block scroll-my-24">
			<Refusal error={error} />
		</span>
	);
}
