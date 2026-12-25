import { type CommandInput } from "@core/command";

/** Kept by the options, the one part a private command's input shares with the interaction it wraps. */
const answeredAt = new WeakMap<CommandInput["options"], number>();

/** Called by `reply()` as it sends, so a game that waits a minute for its players is timed by its own answer. */
export function noteAnswered(input: CommandInput): void {
	if (!answeredAt.has(input.options)) answeredAt.set(input.options, Date.now());
}

/** How long the reader waited for the first answer; the whole run where nothing noted one. */
export function answeredAfter(input: CommandInput, started: number): number {
	return (answeredAt.get(input.options) ?? Date.now()) - started;
}
