import { MutationCache, QueryCache, QueryClient } from "@tanstack/react-query";
import { ApiError, isSignedOut } from "@/lib/api";
import { keys } from "@/lib/queries";

/** Somebody blocked or signed out mid-session is refused on their next request; asking `/auth/me` again shows them why. */
export function createQueryClient(): QueryClient {
	const client: QueryClient = new QueryClient({
		queryCache: new QueryCache({ onError: (error) => recheck(error) }),
		mutationCache: new MutationCache({ onError: (error) => recheck(error) }),
		defaultOptions: {
			// The default holds a request back until the browser calls itself online: a save says "Saving…" for ever, and a
			// host whose bot runs on the same machine cannot use it with the network down.
			mutations: { networkMode: "always" },
			queries: {
				networkMode: "always",
				// Commands in Discord change what every screen shows, so an answer is shared by the parts of one screen, not kept.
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
