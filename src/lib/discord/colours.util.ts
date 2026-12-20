import { EMBED_COLOURS } from "@testify/shared";

/** The colour palette offered by `/announce`, `/create embed` and the dashboard's composer alike. */
export const COLOUR_CHOICES = EMBED_COLOURS.map((colour) => ({ name: colour.name, value: colour.value }));

const HEX = /^#[0-9a-f]{6}$/i;
const DEFAULT_COLOUR = "#7289da";

export function resolveColour(input: string | null): `#${string}` {
	return input !== null && HEX.test(input) ? (input.toLowerCase() as `#${string}`) : DEFAULT_COLOUR;
}
