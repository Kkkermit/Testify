import { type ComponentProps, useSyncExternalStore } from "react";
import { cn } from "@/lib/cn";

function subscribe(onChange: () => void): () => void {
	window.addEventListener("resize", onChange);
	window.visualViewport?.addEventListener("resize", onChange);
	return () => {
		window.removeEventListener("resize", onChange);
		window.visualViewport?.removeEventListener("resize", onChange);
	};
}

/** `innerHeight` shrinks under a pinch zoom, which the layer does not follow. */
function visibleHeight(): number {
	return Math.round(window.innerHeight * (window.visualViewport?.scale ?? 1));
}

/**
 * Covers what is on the screen, for a menu, a dialog or a notice. Opened from an iPhone's Home Screen, `fixed inset-0` and
 * every CSS height can come out a status bar taller than what shows, which only `innerHeight` gives.
 */
export function ScreenLayer({ className, ...props }: ComponentProps<"div">): React.JSX.Element {
	const height = useSyncExternalStore(subscribe, visibleHeight, () => null);

	return (
		<div
			{...props}
			style={{ height: height ?? "100%", maxHeight: "100%" }}
			className={cn("fixed inset-x-0 top-0", className)}
		/>
	);
}
