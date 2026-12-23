import { useLayoutEffect, useRef, useState } from "react";
import { useLocation } from "react-router";

/** Long enough for a title given in two steps, the screen's name and then its server's, to be read once. */
const SETTLE_MS = 100;

/** Reads a new page's title once that page has set it, however long its code takes to arrive. */
export function RouteAnnouncer(): React.JSX.Element {
	const { pathname } = useLocation();
	const [message, setMessage] = useState("");
	const firstRender = useRef(true);

	// A layout effect, so it is watching before the new page's own effect writes the title.
	useLayoutEffect(() => {
		if (firstRender.current) {
			firstRender.current = false;
			return;
		}

		let timer: ReturnType<typeof setTimeout> | undefined;
		const title = document.querySelector("title");
		const observer = new MutationObserver(() => {
			clearTimeout(timer);
			timer = setTimeout(() => {
				observer.disconnect();
				setMessage(document.title);
			}, SETTLE_MS);
		});
		if (title !== null) observer.observe(title, { childList: true });

		return () => {
			clearTimeout(timer);
			observer.disconnect();
		};
	}, [pathname]);

	return (
		<p role="status" aria-live="polite" aria-atomic="true" className="sr-only">
			{message}
		</p>
	);
}
