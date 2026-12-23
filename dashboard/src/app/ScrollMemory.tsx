import { Outlet, ScrollRestoration, useLocation } from "react-router";
import { RouteAnnouncer } from "@/app/RouteAnnouncer";
import { remembersScroll } from "@/lib/trail";

export function ScrollMemory(): React.JSX.Element {
	const { pathname } = useLocation();

	return (
		<>
			{/* The dashboard's screens keep their filters in the address, and a reset to the top would undo each one. */}
			{remembersScroll(pathname) && <ScrollRestoration />}
			{/* Above every shell, because moving between two of them would mount one of its own afresh and say nothing. */}
			<RouteAnnouncer />
			<Outlet />
		</>
	);
}
