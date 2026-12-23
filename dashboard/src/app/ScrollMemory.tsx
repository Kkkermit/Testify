import { Outlet, ScrollRestoration, useLocation } from "react-router";
import { LoadingAnnouncer } from "@/app/LoadingAnnouncer";
import { RouteAnnouncer } from "@/app/RouteAnnouncer";
import { useFocusReturn } from "@/app/useFocusReturn";
import { useCanonical } from "@/hooks/useCanonical";
import { remembersScroll } from "@/lib/trail";

export function ScrollMemory(): React.JSX.Element {
	const { pathname } = useLocation();
	useFocusReturn();
	useCanonical();

	return (
		<>
			{/* The dashboard's screens keep their filters in the address, and a reset to the top would undo each one. */}
			{remembersScroll(pathname) && <ScrollRestoration />}
			{/* Above every shell, because moving between two of them would mount one of its own afresh and say nothing. */}
			<RouteAnnouncer />
			<LoadingAnnouncer />
			<Outlet />
		</>
	);
}
