/** WCAG 2.2 target size (2.5.8): a text-only control needs `min-h-6` to reach 24px. */
export const INLINE_TARGET = "inline-flex min-h-6 items-center";

/** A link drawn as the primary `Button`, for a way forward that leads somewhere rather than doing something here. */
export const PRIMARY_LINK = [
	"bg-primary text-primary-foreground hover:bg-primary-hover rounded-card inline-flex min-h-11 items-center",
	"justify-center gap-2 px-4 py-2 text-sm font-medium transition-colors duration-150",
	"focus-visible:outline-ring focus-visible:outline-2 focus-visible:outline-offset-2",
].join(" ");
