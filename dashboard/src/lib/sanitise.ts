import { containsMarkup, discordTokens, sanitiseText } from "@testify/shared";
import DOMPurify from "dompurify";
import { i18next } from "@/i18n";

// DOMPurify over a free-text box, with Discord's own markup kept; the API is the real boundary.

/** Private-use characters, so a placeholder cannot collide with anything a person can type. */
const OPEN = "\ue000";
const CLOSE = "\ue001";

export function sanitiseInput(value: string): string {
	const tokens: string[] = [];
	const held = value.replace(discordTokens(), (token) => {
		tokens.push(token);
		return `${OPEN}${String(tokens.length - 1)}${CLOSE}`;
	});

	return strip(held).replace(
		new RegExp(`${OPEN}(\\d+)${CLOSE}`, "g"),
		(_match, index: string) => tokens[Number(index)] ?? "",
	);
}

/** The fragment's `textContent`, its ampersands escaped so `?a=1&region=eu` is not read as `®ion=eu`. */
function strip(value: string): string {
	let current = value;

	// Taking one tag out can leave another behind, and each pass that changes the text shortens it.
	for (let pass = 0; pass <= value.length; pass += 1) {
		const fragment = DOMPurify.sanitize(current.replaceAll("&", "&amp;"), {
			ALLOWED_TAGS: [],
			ALLOWED_ATTR: [],
			KEEP_CONTENT: true,
			RETURN_DOM_FRAGMENT: true,
		});
		const next = fragment.textContent;
		if (next === current) return current;
		current = next;
	}

	return current;
}

/** False for a space at an end, which the API takes off: the field would still read as unsaved after its save. */
export function textChanged(draft: string, saved: string): boolean {
	return sanitiseText(draft) !== sanitiseText(saved);
}

/** In the page's language, looked up on every call, which each caller makes while rendering. */
export function markupWarning(value: string): string | null {
	return containsMarkup(value) ? i18next.t("common.markupRefused") : null;
}
