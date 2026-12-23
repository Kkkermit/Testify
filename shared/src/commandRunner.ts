import { z } from "zod";
import { type MarkdownNames } from "./discordMarkdown";
import { COMMAND_NAME, snowflake } from "./schemas";

/** Running an owner command from the browser; embed-based owner commands only, never the panel commands. */

const RUN_LIMITS = { maxStringArg: 2_000, maxArgs: 25 } as const;

export type DroppedOutput = "panel" | "buttons" | "attachment";

export type RunOutput =
	| { kind: "text"; content: string }
	| {
			kind: "embed";
			title: string | null;
			description: string | null;
			colour: number | null;
			fields: { name: string; value: string; inline: boolean }[];
			footer: string | null;
	  }
	/** Something that only works inside Discord, named rather than silently dropped. */
	| { kind: "dropped"; what: DroppedOutput };

export interface CommandRunResult {
	command: string;
	subcommand: string | null;
	ranAt: string;
	outputs: RunOutput[];
	/** What the ids it mentions are called, as far as the bot knows. */
	names: MarkdownNames;
	degraded: boolean;
}

/** An argument value as it survives JSON, coerced against the command's own declared type. */
const argValue = z.union([z.string().max(RUN_LIMITS.maxStringArg), z.number(), z.boolean()]);

export const commandRunRequest = z.object({
	/** Required by a `guildOnly` command, ignored by the rest. */
	guildId: snowflake.nullish(),
	subcommand: z.string().regex(COMMAND_NAME, "is not a subcommand name").nullish(),
	args: z.record(z.string(), argValue).refine((args) => Object.keys(args).length <= RUN_LIMITS.maxArgs, {
		error: `cannot carry more than ${String(RUN_LIMITS.maxArgs)} arguments`,
	}),
});

export type CommandRunRequest = z.infer<typeof commandRunRequest>;

export const commandNameParam = z.object({
	name: z.string().regex(COMMAND_NAME, "is not a command name"),
});
