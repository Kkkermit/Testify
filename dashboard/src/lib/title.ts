/** A page title's parts joined the one way every page joins them, skipping any that is empty. */
export function titleOf(...parts: (string | undefined)[]): string {
	return parts.filter((part) => part !== undefined && part !== "").join(" · ");
}
