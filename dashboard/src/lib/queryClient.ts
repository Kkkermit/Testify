import { MutationCache, QueryCache, QueryClient } from "@tanstack/react-query";
import { ApiError, isSignedOut } from "@/lib/api";
import { keys } from "@/lib/queries";

/** Somebody blocked or signed out mid-session is refused on their next request; asking `/auth/me` again shows them why. */
export function createQueryClient(): QueryClient {
	const client: QueryClient = new QueryClient({
		queryCache: new QueryCache({ onError: (error) => recheck(error) }),
		mutationCache: new MutationCache({ onError: (error) => recheck(error) }),
		defaultOptions: {
			// The default holds a request back until the browser calls itself online, and a save says "Saving…" for ever.
			mutations: { networkMode: "always" },
			queries: {
				networkMode: "always",
				// `always` turns this off, and a screen that failed offline would then stay failed.
				refetchOnReconnect: true,
				staleTime: 5_000,
				// Retrying a refusal only delays the screen that explains it.
				retry: (failureCount, error) => !(error instanceof ApiError && error.status < 500) && failureCount < 2,
			},
		},
	});

	function recheck(error: Error): void {
		if (error instanceof ApiError && (error.code === "blacklisted" || isSignedOut(error)))
			void client.invalidateQueries({ queryKey: keys.me() });
	}

	return client;
}
