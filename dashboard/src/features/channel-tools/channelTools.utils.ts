import { SLOWMODE_SECONDS, type ToolChannel } from "@testify/shared";

export function slowmodeChoices(current: number): number[] {
	const choices: readonly number[] = SLOWMODE_SECONDS;
	return (choices.includes(current) ? choices : [...choices, current]).toSorted((a, b) => a - b);
}

export function restricted(channels: readonly ToolChannel[]): ToolChannel[] {
	return channels.filter((channel) => channel.locked || channel.slowmodeSeconds > 0);
}
