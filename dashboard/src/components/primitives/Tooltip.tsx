import { cloneElement, type RefCallback, useCallback, useEffect, useRef, type ReactElement, type Ref } from "react";
import { type Instance, type Placement } from "tippy.js";
import { prefersReducedMotion } from "@/hooks/usePrefersReducedMotion";
import "tippy.js/dist/tippy.css";

/** Drives tippy.js directly, because `@tippyjs/react` reads `element.ref`, which React 19 removed. */
export function Tooltip({
	label,
	placement = "top",
	children,
}: {
	label: string;
	placement?: Placement;
	children: ReactElement<{ ref?: Ref<HTMLElement> }>;
}): React.JSX.Element {
	const anchorRef = useRef<HTMLElement>(null);

	// A page can hold hundreds of these, so the box, and tippy itself, are only made for one somebody reaches.
	useEffect(() => {
		const anchor = anchorRef.current;
		if (anchor === null) return;

		// A tap on one of these already does something, and a box shown mid-swipe stops the drawer scrolling.
		const tapActs = anchor.matches("a, button");
		let tapped = false;
		let here = false;
		let box: Instance | undefined;

		// tippy binds no key handler, so Escape is handled here (WCAG 2.2, 1.4.13).
		const dismiss = (event: KeyboardEvent): void => {
			if (event.key === "Escape") box?.hide();
		};

		const remove = (): void => {
			document.removeEventListener("keydown", dismiss);
			const made = box;
			box = undefined;
			made?.destroy();
		};

		const make = async (): Promise<void> => {
			const { default: tippy } = await import("tippy.js");
			if (!here || box !== undefined) return;

			document.addEventListener("keydown", dismiss);
			box = tippy(anchor, {
				content: label,
				theme: "testify",
				placement,
				// Slow to open so a passing pointer does not fire it, and slow to close so the pointer can reach the box
				// (WCAG 2.2, 1.4.13).
				delay: [350, 120],
				interactive: true,
				interactiveBorder: 8,
				duration: prefersReducedMotion() ? 0 : 120,
				trigger: "mouseenter focusin",
				aria: { content: "describedby", expanded: false },
				touch: !tapActs,
				appendTo: () => document.body,
				showOnCreate: true,
				onHidden: remove,
			});
		};

		const open = (): void => {
			here = true;
			void make();
		};
		const point = (event: PointerEvent): void => {
			tapped = tapActs && event.pointerType === "touch";
			if (!tapped) open();
		};
		const focus = (): void => {
			if (!tapped) open();
		};
		const leave = (): void => {
			here = false;
		};
		// Not on `pointerleave`, which a finger sends before the focus its tap brings.
		const blur = (): void => {
			leave();
			tapped = false;
		};

		anchor.addEventListener("pointerenter", point);
		anchor.addEventListener("focusin", focus);
		anchor.addEventListener("pointerleave", leave);
		anchor.addEventListener("focusout", blur);

		return () => {
			leave();
			anchor.removeEventListener("pointerenter", point);
			anchor.removeEventListener("focusin", focus);
			anchor.removeEventListener("pointerleave", leave);
			anchor.removeEventListener("focusout", blur);
			remove();
		};
	}, [label, placement]);

	// The child keeps its own ref too, or a caller that focuses its button finds nothing behind it.
	const own = children.props.ref;
	const ref = useCallback<RefCallback<HTMLElement>>(
		(node) => {
			anchorRef.current = node;
			if (typeof own === "function") own(node);
			else if (own !== null && own !== undefined) own.current = node;
		},
		[own],
	);

	return cloneElement(children, { ref });
}
