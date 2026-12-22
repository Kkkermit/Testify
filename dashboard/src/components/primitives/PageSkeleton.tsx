import { Skeleton } from "@/components/primitives/Skeleton";
import { cn } from "@/lib/cn";

/** A page's shape while its code or its reader is on the way. `index.html` draws the `framed` one before any script. */
export function PageSkeleton({ framed = false }: { framed?: boolean }): React.JSX.Element {
	return (
		<div className={cn("flex w-full flex-col gap-4", framed && "mx-auto max-w-6xl px-4 pt-6 sm:px-6")}>
			<Skeleton className="h-8 w-48" />
			<Skeleton className="h-64 w-full" />
		</div>
	);
}
