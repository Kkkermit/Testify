import { useEffect } from "react";
import { useLocation } from "react-router";
import { prefersReducedMotion } from "@/hooks/usePrefersReducedMotion";

export function useHashTarget(): void {
	const { hash, key } = useLocation();

	useEffect(() => {
		if (hash === "") return;

		// The target needs `tabIndex={-1}`, or focus stays in the sidebar while the page scrolls.
		const target = document.getElementById(hash.slice(1));
		if (target === null) return;

		target.scrollIntoView({ behavior: prefersReducedMotion() ? "auto" : "smooth", block: "start" });
		target.focus({ preventScroll: true });
		// `key` changes on every navigation, including a repeat click of the current link.
	}, [hash, key]);
}

/** For text that arrives after its page: the router looks for the heading once, before it exists, and stays at the top. */
export function useLateHashTarget(ready = true): void {
	const { hash } = useLocation();

	useEffect(() => {
		// Already scrolled is a position Back or Forward put back.
		if (!ready || hash === "" || window.scrollY > 0) return;
		document.getElementById(hash.slice(1))?.scrollIntoView();
	}, [ready, hash]);
}
