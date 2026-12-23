import { type ReactNode } from "react";
import { Skeleton } from "@/components/primitives/Skeleton";

/** Given nothing, it holds the line, so the screen below does not move when the summary arrives. */
export function Summary({ children }: { children?: ReactNode }): React.JSX.Element {
	if (children === undefined) return <Skeleton className="h-12 w-full max-w-prose sm:h-6" />;

	return <p className="text-foreground max-w-prose text-base">{children}</p>;
}
