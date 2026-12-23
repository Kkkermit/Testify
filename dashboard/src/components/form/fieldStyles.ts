export const LABEL = "text-muted-foreground text-[0.8125rem] font-medium";

export const FIELD_GROUP = "flex min-w-0 flex-col gap-2";

/** As tall as a `Button`, so the two line up in a row. 16px under a finger, or an iPhone zooms the page in on focus. */
export const FIELD =
	"bg-card border-input focus-visible:border-ring aria-invalid:border-destructive-text min-h-11 w-full rounded-field border px-3 py-2 text-sm transition-colors duration-150 focus-visible:outline-1 focus-visible:outline-offset-0 pointer-coarse:text-base";

/** A complete `<select>`; the chevron room is a utility because base-layer padding loses to one. */
export const SELECT = `${FIELD} pr-9 text-ellipsis`;

export const SCROLL_LIST = "border-border max-h-56 overflow-y-auto rounded-field border";

export const CHECK_ROW = "flex items-center gap-2 px-3 py-2 text-sm transition-colors duration-150";
