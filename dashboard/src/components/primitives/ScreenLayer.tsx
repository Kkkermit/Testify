import { type ComponentProps, useSyncExternalStore } from "react";
import { cn } from "@/lib/cn";

function subscribe(onChange: () => void): () => void {
	const view = window.visualViewport;
	view?.addEventListener("resize", onChange);
	view?.addEventListener("scroll", onChange);
	return () => {
		view?.removeEventListener("resize", onChange);
		view?.removeEventListener("scroll", onChange);
	};
}

/** The part of the page that shows, as "top height", or null to fill the page: when zoomed in, or where nothing says. */
function showing(): string | null {
	const view = window.visualViewport;
	if (!view || view.scale > 1.01) return null;
	return `${Math.max(0, view.offsetTop)} ${view.height + Math.min(0, view.offsetTop)}`;
}

/**
 * Covers what is on the screen, for a menu, a dialog or a notice. Opened from an iPhone's Home Screen, a page can be laid
 * out a status bar taller than what shows, and `fixed inset-0` and every CSS height with it. Only `visualViewport` is right.
 */
export function ScreenLayer({ className, ...props }: ComponentProps<"div">): React.JSX.Element {
	const [top, height] =
		useSyncExternalStore(subscribe, showing, () => null)
			?.split(" ")
			.map(Number) ?? [];

	return <div {...props} style={{ top, height }} className={cn("fixed inset-0", className)} />;
}
