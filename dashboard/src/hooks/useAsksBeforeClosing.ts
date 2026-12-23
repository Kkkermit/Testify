import { useEffect } from "react";

/** The browser asks before the tab is closed or reloaded for as long as `when` is true. */
export function useAsksBeforeClosing(when: boolean): void {
	useEffect(() => {
		if (!when) return;
		const ask = (event: BeforeUnloadEvent): void => {
			event.preventDefault();
		};

		window.addEventListener("beforeunload", ask);
		return () => {
			window.removeEventListener("beforeunload", ask);
		};
	}, [when]);
}
