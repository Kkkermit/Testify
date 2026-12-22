import { AppShell } from "@/app/AppShell";
import { PageSkeleton } from "@/components/primitives";
import { useMe } from "@/features/auth/useMe";
import { SiteShell } from "@/features/site/SiteShell";
import { useSite } from "@/features/site/useSite";

export function ReaderShell(): React.JSX.Element {
	const site = useSite();
	const dashboard = site.data?.dashboard === true;
	const me = useMe({ enabled: dashboard });

	// Waits for the first answer only: the frame below asks again after a failure, and waiting for that would unmount it.
	if (!site.isFetched || (dashboard && !me.isFetched)) return <PageSkeleton framed />;

	return dashboard && me.data !== null && me.data !== undefined ? <AppShell /> : <SiteShell column />;
}
