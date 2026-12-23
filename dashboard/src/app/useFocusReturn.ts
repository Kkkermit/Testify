import { useEffect } from "react";

/** Chrome takes focus from a control the moment it is disabled, as a switch is while it saves, so it is given back after. */
export function useFocusReturn(): void {
	useEffect(() => {
		let taken: EventTarget | null = null;

		const onFocusIn = (event: FocusEvent): void => {
			taken = event.target;
		};
		const onFocusOut = ({ target }: FocusEvent): void => {
			if (!(target instanceof Element && target.matches(":disabled"))) taken = null;
		};
		const observer = new MutationObserver((changes) => {
			if (document.activeElement !== document.body) return;
			const control = changes.find((change) => change.target === taken)?.target;
			if (control instanceof HTMLElement) control.focus({ preventScroll: true });
		});

		document.addEventListener("focusin", onFocusIn);
		document.addEventListener("focusout", onFocusOut);
		observer.observe(document.body, { subtree: true, attributeFilter: ["disabled"] });

		return () => {
			document.removeEventListener("focusin", onFocusIn);
			document.removeEventListener("focusout", onFocusOut);
			observer.disconnect();
		};
	}, []);
}
