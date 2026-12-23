import { Outlet, ScrollRestoration, useLocation } from "react-router";
import { useCanonical } from "@/hooks/useCanonical";
import { remembersScroll } from "@/lib/trail";

export function ScrollMemory(): React.JSX.Element {
	const { pathname } = useLocation();
	useCanonical();

	return (
		<>
			{/* The dashboard's screens keep their filters in the address, and a reset to the top would undo each one. */}
			{remembersScroll(pathname) && <ScrollRestoration />}
			<Outlet />
		</>
	);
}
