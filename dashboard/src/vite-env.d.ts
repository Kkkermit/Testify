/// <reference types="vite/client" />

/** True on the Vite dev server only; the route error screen shows its stack when it is set. */
declare const __DEV_ERRORS__: boolean | undefined;

declare module "*.json?words=everywhere" {
	const words: Record<string, unknown>;
	export default words;
}
