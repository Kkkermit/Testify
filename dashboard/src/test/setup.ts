import { subscribe, unsubscribe } from "node:diagnostics_channel";
import "@testing-library/jest-dom";
import { configure } from "@testing-library/react";
import { setupServer } from "msw/node";
import { handlers } from "@/test/handlers";
import "@/i18n";

// A loaded CI runner can push a render past the 1s default, and a whole test past Jest's 5s.
configure({ asyncUtilTimeout: 3_000 });
jest.setTimeout(20_000);

export const server = setupServer(...handlers);

/** MSW destroys a socket without closing its handle, and an open handle keeps this file's whole page in memory. */
const CONNECTED = "undici:client:connected";
interface MockedSocket {
	_handle: { close: () => void } | null;
}
const sockets = new Set<MockedSocket>();
const remember = (message: unknown): void => {
	sockets.add((message as { socket: MockedSocket }).socket);
};

// "error" rather than "warn": a request nothing handles is a test lying about what the API does.
beforeAll(() => {
	subscribe(CONNECTED, remember);
	server.listen({ onUnhandledFrame: "error" });
});

afterEach(() => {
	server.resetHandlers();
	// Any test that draws the bot remembers its name and look, which would answer the next test before its request did.
	localStorage.removeItem("testify:botName");
	localStorage.removeItem("testify:botLook");
});

// One sent as a file ends would reach whatever really listens on port 80, whose connection the next file is then given.
const ended = new AbortController();

afterAll(() => {
	ended.abort();
	server.close();
	unsubscribe(CONNECTED, remember);
	for (const socket of sockets) socket._handle?.close();
	sockets.clear();
});

// jsdom has no `matchMedia`, and the motion hooks read it.
window.matchMedia = jest.fn().mockImplementation((query: string) => ({
	matches: false,
	media: query,
	onchange: null,
	addEventListener: jest.fn(),
	removeEventListener: jest.fn(),
	dispatchEvent: jest.fn(),
}));

// jsdom lays nothing out, so these are stubbed; every browser the build targets has both.
globalThis.ResizeObserver = class {
	observe = jest.fn();
	unobserve = jest.fn();
	disconnect = jest.fn();
};

Element.prototype.scrollIntoView = jest.fn();

// jsdom loads no stylesheet, so an accessible name joins flex items and block spans with no space where a browser
// puts one; these are the display rules a name depends on.
const displayRules = document.createElement("style");
displayRules.textContent = [
	".block, :is(.flex, .inline-flex, .grid, .inline-grid) > * { display: block; }",
	".flex { display: flex; } .inline-flex { display: inline-flex; } .grid { display: grid; }",
].join("\n");
document.head.append(displayRules);

// Node's fetch demands an absolute URL where a browser resolves against the document, so the harness supplies the origin.
const nodeFetch = globalThis.fetch;
globalThis.fetch = (input: RequestInfo | URL, init?: RequestInit) =>
	nodeFetch(typeof input === "string" && input.startsWith("/") ? new URL(input, window.location.origin) : input, {
		...init,
		signal: AbortSignal.any([ended.signal, ...(init?.signal ? [init.signal] : [])]),
	});
