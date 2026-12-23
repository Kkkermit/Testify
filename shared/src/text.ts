import { z } from "zod";
import { containsMarkup, MARKUP_REFUSAL } from "./markup";

/** Every free-text field the API accepts: controls and bidi overrides stripped, HTML refused, length checked last. */

/** C0 and C1 controls, minus the tab and newline a multi-line template legitimately contains. */
// eslint-disable-next-line no-control-regex -- Matching control characters is the entire job of this line.
const CONTROL = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/g;

/** What a joiner is part of the spelling between: the halves of one emoji, and Arabic or Devanagari letters. */
const JOINER =
	"(?<=[\\p{Extended_Pictographic}\\p{Emoji_Modifier}\\ufe0f])\\u200d(?=\\p{Extended_Pictographic})" +
	"|(?<=[\\p{Script=Arabic}\\p{Script=Devanagari}])[\\u200c\\u200d](?=[\\p{Script=Arabic}\\p{Script=Devanagari}])";

/** Bidi marks and overrides, and format characters that draw nothing: a stored string reads other than as typed. */
const INVISIBLE = new RegExp(
	`(?!${JOINER})[\\u00ad\\u061c\\u180e\\u200b-\\u200f\\u202a-\\u202e\\u2060-\\u2064\\u2066-\\u206f\\ufeff\\ufff9-\\ufffb]`,
	"gu",
);

export function sanitiseText(value: string): string {
	return value.normalize("NFC").replace(CONTROL, "").replace(INVISIBLE, "").trim();
}

export function sanitiseLine(value: string): string {
	return sanitiseText(value).replace(/\s+/g, " ");
}

/** The length is checked after the strip, so padding with zero-width spaces cannot pass the minimum. */
export function plainText(min: number, max: number): z.ZodType<string, string> {
	return z.string().transform(sanitiseText).pipe(bounds(min, max));
}

export function plainLine(min: number, max: number): z.ZodType<string, string> {
	return z.string().transform(sanitiseLine).pipe(bounds(min, max));
}

function bounds(min: number, max: number): z.ZodType<string, string> {
	return z
		.string()
		.min(min, "cannot be empty")
		.max(max, "is too long")
		.refine((value) => !containsMarkup(value), MARKUP_REFUSAL);
}
