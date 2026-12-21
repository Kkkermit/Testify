import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, type RenderResult, waitFor } from "@testing-library/react";
import { type ReactElement } from "react";
import { createMemoryRouter, parsePath, RouterProvider } from "react-router";
import { UndoProvider } from "@/app/UndoProvider";

/** A fresh QueryClient per test, or one test's cached `/auth/me` answers the next one's question. */
export function renderWithProviders(
	ui: ReactElement,
	options: { route?: string; path?: string; state?: unknown } = {},
): RenderResult & {
	client: QueryClient;
	settled: () => Promise<void>;
	search: () => string;
	pathname: () => string;
	state: () => unknown;
} {
	// A query with its own retry would otherwise wait a second and then two before the test sees its failure.
	const client = new QueryClient({ defaultOptions: { queries: { retry: false, retryDelay: 0 } } });

	const router = createMemoryRouter([{ path: options.path ?? "/", element: <UndoProvider>{ui}</UndoProvider> }], {
		initialEntries: [{ ...parsePath(options.route ?? options.path ?? "/"), state: options.state }],
	});

	return {
		...render(
			<QueryClientProvider client={client}>
				<RouterProvider router={router} />
			</QueryClientProvider>,
		),
		client,
		// A query answering after the test's last check updates the page outside `act`, and axe would audit it mid-load.
		settled: () => waitFor(() => expect(client.isFetching()).toBe(0)),
		// A memory router never touches `window.location`, so a test that pins URL state has to ask the router.
		search: () => router.state.location.search,
		pathname: () => router.state.location.pathname,
		state: () => router.state.location.state as unknown,
	};
}
