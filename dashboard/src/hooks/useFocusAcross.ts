import { type RefCallback, useCallback, useEffect, useRef } from "react";

// Never the destructive one, or a second press of Enter would confirm what the first only asked about.
const CONTROL = "input:enabled, select:enabled, textarea:enabled, button:enabled:not([data-variant='destructive'])";

/** Chrome leaves focus on a control that has just been disabled until it next draws the page. */
function hasLostFocus(): boolean {
	const held = document.activeElement;
	return held === null || held === document.body || held.matches(":disabled");
}

/**
 * Focuses the first control of the new `view` when the one just pressed in the box went with the old. `quietly` is for a
 * field nobody asked for, as after a save: it never opens a phone's keyboard or scrolls back to where the field is.
 */
export function useFocusAcross(view: unknown, { quietly = false } = {}): RefCallback<HTMLElement> {
	const box = useRef<HTMLElement | null>(null);
	const last = useRef(view);
	const usedLast = useRef(false);

	useEffect(() => {
		const note = ({ target }: Event): void => {
			usedLast.current = target instanceof Node && box.current?.contains(target) === true;
		};

		document.addEventListener("pointerdown", note, true);
		document.addEventListener("focusin", note, true);
		return () => {
			document.removeEventListener("pointerdown", note, true);
			document.removeEventListener("focusin", note, true);
		};
	}, []);

	useEffect(() => {
		if (last.current === view) return;
		last.current = view;
		if (!usedLast.current || !hasLostFocus()) return;
		if (quietly && window.matchMedia("(pointer: coarse)").matches) return;
		box.current?.querySelector<HTMLElement>(CONTROL)?.focus({ preventScroll: quietly });
	}, [view, quietly]);

	return useCallback((element) => {
		box.current = element;
	}, []);
}
