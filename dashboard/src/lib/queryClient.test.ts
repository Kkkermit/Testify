import { MutationObserver, onlineManager } from "@tanstack/react-query";
import { ApiError } from "@/lib/api";
import { keys } from "@/lib/queries";
import { createQueryClient } from "@/lib/queryClient";
import { me } from "@/test/fixtures/session";

const refusal = (code: string, status = 403): ApiError => new ApiError(status, { error: { code, message: "No." } });

describe("the query client", () => {
	/** Blocked mid-session, the next request is refused, and only asking `/auth/me` again shows the reader why. */
	it("asks who the reader is again when a query or a write is refused as blacklisted, and not for other refusals", async () => {
		const client = createQueryClient();
		client.setQueryData(keys.me(), me);

		await client
			.query({ queryKey: ["other"], queryFn: () => Promise.reject(refusal("missing_manage_guild")) })
			.catch(() => undefined);
		expect(client.getQueryState(keys.me())?.isInvalidated).toBe(false);

		await client
			.query({ queryKey: ["blocked"], queryFn: () => Promise.reject(refusal("blacklisted")) })
			.catch(() => undefined);
		expect(client.getQueryState(keys.me())?.isInvalidated).toBe(true);

		client.setQueryData(keys.me(), me);
		await new MutationObserver(client, { mutationFn: () => Promise.reject(refusal("blacklisted")) })
			.mutate()
			.catch(() => undefined);
		expect(client.getQueryState(keys.me())?.isInvalidated).toBe(true);
	});

	it("sends a write while the browser says it is offline, so the failure is shown rather than waited out", async () => {
		onlineManager.setOnline(false);
		const send = jest.fn(() => Promise.reject(new TypeError("Failed to fetch")));

		await new MutationObserver(createQueryClient(), { mutationFn: send }).mutate().catch(() => undefined);
		onlineManager.setOnline(true);

		expect(send).toHaveBeenCalled();
	});

	it("asks again when the sign-in has ended, so the page can say so", async () => {
		const client = createQueryClient();
		client.setQueryData(keys.me(), me);

		await new MutationObserver(client, { mutationFn: () => Promise.reject(refusal("unauthenticated", 401)) })
			.mutate()
			.catch(() => undefined);

		expect(client.getQueryState(keys.me())?.isInvalidated).toBe(true);
	});
});
