import { type RefCallback, useCallback, useEffect, useRef } from "react";

// Never the destructive one, or a second press of Enter would confirm what the first only asked about.
const CONTROL = "input:enabled, select:enabled, textarea:enabled, button:enabled:not([data-variant='destructive'])";

/** For a box whose controls swap as `view` changes: when the one just pressed went with the old view, the first of the new takes focus. */
export function useFocusAcross(view: unknown): RefCallback<HTMLElement> {
	const box = useRef<HTMLElement | null>(null);
	const last = useRef(view);

	useEffect(() => {
		if (last.current === view) return;
		last.current = view;
		if (document.activeElement === document.body) box.current?.querySelector<HTMLElement>(CONTROL)?.focus();
	}, [view]);

	return useCallback((element) => {
		box.current = element;
	}, []);
}
