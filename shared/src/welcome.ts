import { z } from "zod";
import { snowflake } from "./schemas";
import { plainText } from "./text";

export const WELCOME_LIMITS = {
	maxMessage: 1_500,
	/** Bigger than this and the guild settings document starts to matter. */
	maxBackgroundBytes: 4 * 1024 * 1024,
} as const;

export const WELCOME_STYLES = ["text", "embed", "card"] as const;

export type WelcomeStyle = (typeof WELCOME_STYLES)[number];

export function isWelcomeStyle(value: string): value is WelcomeStyle {
	return (WELCOME_STYLES as readonly string[]).includes(value);
}

export const WELCOME_PLACEHOLDERS = ["{user}", "{username}", "{server}", "{count}"] as const;

export type WelcomePlaceholder = (typeof WELCOME_PLACEHOLDERS)[number];

export const DEFAULT_WELCOME_MESSAGE = "Welcome to **{server}**, {user}! You are member **{count}**.";

export interface GreetingContext {
	mention: string;
	username: string;
	serverName: string;
	memberCount: number;
}

const PLACEHOLDER = /\{(?:user|username|server|count)\}/g;

/**
 * Fills the placeholders in one pass, so a server named "{count} club" is not filled in again; the dashboard's preview
 * and the bot's own post both come from here.
 */
export function fillTemplate(template: string, context: GreetingContext): string {
	const values: Record<WelcomePlaceholder, string> = {
		"{user}": context.mention,
		"{username}": context.username,
		"{server}": context.serverName,
		"{count}": String(context.memberCount),
	};
	return template.replace(PLACEHOLDER, (placeholder) => values[placeholder as WelcomePlaceholder]);
}

export interface WelcomeConfigResponse {
	/** False when no greeting is configured at all, which is how the bot stores "off". */
	enabled: boolean;
	channelId: string | null;
	message: string;
	style: WelcomeStyle;
	/** The image itself is never sent — it is a Buffer in the database and megabytes on the wire. */
	hasBackground: boolean;
}

export const welcomePatchSchema = z
	.object({
		enabled: z.boolean(),
		channelId: snowflake.nullable(),
		message: plainText(1, WELCOME_LIMITS.maxMessage),
		style: z.enum(WELCOME_STYLES),
	})
	.partial()
	.refine((patch) => Object.keys(patch).length > 0, "must change something");

export type WelcomePatch = z.infer<typeof welcomePatchSchema>;
