import { useEffect, useRef } from "react";
import { useLocation } from "react-router";

/** The server writes the canonical link for the page it sends, and a phone's share menu shares that link from every later one. */
export function useCanonical(): void {
	const { pathname } = useLocation();
	const served = useRef(pathname);

	useEffect(() => {
		if (pathname !== served.current) document.querySelector('link[rel="canonical"]')?.remove();
	}, [pathname]);
}
