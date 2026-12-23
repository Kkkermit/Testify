import { useMe } from "@/features/auth/useMe";
import { useSite } from "@/features/site/useSite";

interface Reader {
	isPending: boolean;
	signedIn: boolean;
	/** False on a host with no dashboard, where nobody can. */
	canSignIn: boolean;
}

/** Who is reading a page that needs no account. A host with no dashboard is never asked, since it would only refuse. */
export function useReader(): Reader {
	const site = useSite();
	const canSignIn = site.data?.dashboard === true;
	const me = useMe({ enabled: canSignIn });

	return {
		isPending: site.isPending || (canSignIn && me.isPending),
		signedIn: canSignIn && me.data !== null && me.data !== undefined,
		canSignIn,
	};
}
