import { lazy, Suspense, useRef } from "react";
import { Navigate, Outlet, useLocation } from "react-router";
import { ErrorPage } from "@/app/ErrorState";
import { PageSkeleton } from "@/components/primitives";
import { useMe } from "@/features/auth/useMe";
import { DashboardOff } from "@/features/site/components/DashboardOff";
import { ApiError } from "@/lib/api";

const BlockedPage = lazy(async () => ({ default: (await import("@/features/account/BlockedPage")).BlockedPage }));

/** Not access control: the API refuses too. */
export function RequireAuth(): React.JSX.Element {
	const location = useLocation();
	const me = useMe();
	const wasSignedIn = useRef(false);
	if (me.data) wasSignedIn.current = true;

	if (me.isPending) return <PageSkeleton framed />;
	// With the dashboard off the bot has no account routes at all.
	if (me.isLoadingError && me.error instanceof ApiError && me.error.status === 404) return <DashboardOff />;
	if (me.isLoadingError) {
		return (
			<main className="mx-auto w-full max-w-3xl p-4 sm:p-6">
				<ErrorPage error={me.error} onRetry={() => void me.refetch()} />
			</main>
		);
	}

	if (me.data === null) {
		const returnTo = `${location.pathname}${location.search}`;
		const why = wasSignedIn.current ? "&error=ended" : "";
		return <Navigate to={`/sign-in?returnTo=${encodeURIComponent(returnTo)}${why}`} replace />;
	}

	// The API refuses a blocked account everything else, so every signed-in address shows it this one page.
	if (me.data.blacklist) {
		return (
			<Suspense fallback={<PageSkeleton framed />}>
				<BlockedPage user={me.data.user} notice={me.data.blacklist} />
			</Suspense>
		);
	}

	return <Outlet />;
}
