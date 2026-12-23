import { useRef } from "react";
import { Navigate, Outlet, useLocation } from "react-router";
import { ErrorState } from "@/app/ErrorState";
import { PageSkeleton } from "@/components/primitives";
import { BlockedPage } from "@/features/account/BlockedPage";
import { useMe } from "@/features/auth/useMe";

/** Not access control: the API refuses too. */
export function RequireAuth(): React.JSX.Element {
	const location = useLocation();
	const me = useMe();
	const wasSignedIn = useRef(false);
	if (me.data) wasSignedIn.current = true;

	if (me.isPending) return <PageSkeleton framed />;
	if (me.isLoadingError) {
		return (
			<main className="mx-auto w-full max-w-3xl p-4 sm:p-6">
				<ErrorState error={me.error} onRetry={() => void me.refetch()} />
			</main>
		);
	}

	if (me.data === null) {
		const returnTo = `${location.pathname}${location.search}`;
		const why = wasSignedIn.current ? "&error=ended" : "";
		return <Navigate to={`/sign-in?returnTo=${encodeURIComponent(returnTo)}${why}`} replace />;
	}

	// The API refuses a blocked account everything else, so every signed-in address shows it this one page.
	if (me.data.blacklist) return <BlockedPage user={me.data.user} notice={me.data.blacklist} />;

	return <Outlet />;
}
