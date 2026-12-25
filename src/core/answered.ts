import { type CommandInput } from "@core/command";

const answeredAt = new WeakMap<CommandInput, number>();

/** Called by `reply()` as it sends, so a game that waits a minute for its players is timed by its own answer. */
export function noteAnswered(input: CommandInput): void {
	if (!answeredAt.has(input)) answeredAt.set(input, Date.now());
}

/** How long the reader waited for the first answer; the whole run where nothing noted one. */
export function answeredAfter(input: CommandInput, started: number): number {
	return (answeredAt.get(input) ?? Date.now()) - started;
}
