import { AlertTriangle } from "lucide-react";
import { type ReactNode } from "react";

/** `urgent` is for something that just failed: a screen reader reads an alert as it appears, and may miss a status. */
export function Warning({
	id,
	urgent = false,
	children,
}: {
	id?: string;
	urgent?: boolean;
	children: ReactNode;
}): React.JSX.Element {
	return (
		<span
			id={id}
			className="text-warning motion-fade mt-2 flex items-start gap-2 text-xs"
			role={urgent ? "alert" : "status"}
		>
			<AlertTriangle size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
			<span className="max-w-prose min-w-0 text-pretty">{children}</span>
		</span>
	);
}
