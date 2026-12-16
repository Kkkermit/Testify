import { http, HttpResponse } from "msw";
import { api, ApiError, isRefusal } from "@/lib/api";
import { server } from "@/test/setup";

function clearCookies(): void {
	for (const part of document.cookie.split("; ")) {
		document.cookie = `${part.split("=")[0] ?? ""}=; max-age=0`;
	}
}

describe("the API client", () => {
	afterEach(clearCookies);

	/** The double-submit token is what stops another site posting on the signed-in user's behalf. */
	it("echoes the CSRF cookie back as a header on a write", async () => {
		document.cookie = "dash_csrf=a-secret";
		let sent: string | null = null;
		server.use(
			http.post("/api/thing", ({ request }) => {
				sent = request.headers.get("x-csrf-token");
				return new HttpResponse(null, { status: 204 });
			}),
		);

		await api.post("/thing");
		expect(sent).toBe("a-secret");
	});

	/** A subdomain can plant an unprefixed copy beside the server's own, and only the `__Host-` one is the server's. */
	it("sends the __Host- CSRF cookie over a plain one beside it", async () => {
		const cookies = jest
			.spyOn(Document.prototype, "cookie", "get")
			.mockReturnValue("dash_csrf=planted; __Host-dash_csrf=the-real-one");
		let sent: string | null = null;
		server.use(
			http.post("/api/thing", ({ request }) => {
				sent = request.headers.get("x-csrf-token");
				return new HttpResponse(null, { status: 204 });
			}),
		);

		await api.post("/thing");
		cookies.mockRestore();
		expect(sent).toBe("the-real-one");
	});

	/** A GET can never mutate anything, so sending the token on one would only widen where it leaks. */
	it("does not send the token on a read", async () => {
		document.cookie = "dash_csrf=a-secret";
		let sent: string | null = "unset";
		server.use(
			http.get("/api/thing", ({ request }) => {
				sent = request.headers.get("x-csrf-token");
				return HttpResponse.json({});
			}),
		);

		await api.get("/thing");
		expect(sent).toBeNull();
	});

	it("copes with there being no CSRF cookie yet", async () => {
		server.use(http.delete("/api/thing", () => new HttpResponse(null, { status: 204 })));

		await expect(api.delete("/thing")).resolves.toBeUndefined();
	});

	/** The server reads a body only as JSON, and counts a put-back or a backup apart from an ordinary save. */
	it("labels a body as JSON and says how a change was made only when asked", async () => {
		const seen: { type: string | null; via: string | null }[] = [];
		server.use(
			http.all("/api/thing", ({ request }) => {
				seen.push({ type: request.headers.get("content-type"), via: request.headers.get("x-testify-via") });
				return new HttpResponse(null, { status: 204 });
			}),
		);

		await api.put("/thing", { a: 1 }, { via: "put_back" });
		await api.patch("/thing", { a: 1 });
		await api.get("/thing");

		expect(seen).toEqual([
			{ type: "application/json", via: "put_back" },
			{ type: "application/json", via: null },
			{ type: null, via: null },
		]);
	});

	/** An undoable delete is sent as the tab closes, and only a keepalive request outlives the page. */
	it("keeps a delete alive past the page, and nothing else", async () => {
		server.use(http.all("/api/thing", () => new HttpResponse(null, { status: 204 })));
		const fetching = jest.spyOn(globalThis, "fetch");

		await api.delete("/thing");
		await api.post("/thing", {});

		expect(fetching.mock.calls.map(([, init]) => init?.keepalive)).toEqual([true, false]);
	});

	/** A refusal re-asks whether the reader still has access; a fault or a bad request is not one. */
	it("counts only a 401, 403 or 404 as a refusal", () => {
		const answered = (status: number): ApiError => new ApiError(status, { error: { code: "x", message: "" } });

		expect([401, 403, 404, 400, 409, 500].map((status) => isRefusal(answered(status)))).toEqual([
			true,
			true,
			true,
			false,
			false,
			false,
		]);
		expect(isRefusal(new Error("offline"))).toBe(false);
		expect(answered(400).issues).toEqual([]);
	});

	/** A 204 has no body, and calling `.json()` on it throws. */
	it("returns nothing for an empty response", async () => {
		server.use(http.post("/api/thing", () => new HttpResponse(null, { status: 204 })));

		expect(await api.post("/thing")).toBeUndefined();
	});

	/** A reverse proxy returning an HTML error page must not become "undefined is not an object". */
	it("still reports the status when the error body is not JSON", async () => {
		server.use(http.get("/api/thing", () => new HttpResponse("<html>gateway</html>", { status: 502 })));

		await expect(api.get("/thing")).rejects.toThrow(/status 502/);
	});
});
