import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, type RenderResult } from "@testing-library/react";
import { type ReactElement } from "react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { UndoProvider } from "@/app/UndoProvider";

/** A fresh QueryClient per test, or one test's cached `/auth/me` answers the next one's question. */
export function renderWithProviders(
	ui: ReactElement,
	options: { route?: string; path?: string } = {},
): RenderResult & { client: QueryClient; search: () => string; pathname: () => string } {
	// A query with its own retry would otherwise wait a second and then two before the test sees its failure.
	const client = new QueryClient({ defaultOptions: { queries: { retry: false, retryDelay: 0 } } });

	const router = createMemoryRouter([{ path: options.path ?? "/", element: <UndoProvider>{ui}</UndoProvider> }], {
		initialEntries: [options.route ?? options.path ?? "/"],
	});

	return {
		...render(
			<QueryClientProvider client={client}>
				<RouterProvider router={router} />
			</QueryClientProvider>,
		),
		client,
		// A memory router never touches `window.location`, so a test that pins URL state has to ask the router.
		search: () => router.state.location.search,
		pathname: () => router.state.location.pathname,
	};
}
