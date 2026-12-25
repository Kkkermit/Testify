/** The whole number typed into a field, or null for anything else or one outside the bounds. */
export function numberIn(raw: string, min: number, max: number): number | null {
	const value = Number(raw.trim());
	if (raw.trim() === "" || !Number.isInteger(value)) return null;
	return value >= min && value <= max ? value : null;
}
