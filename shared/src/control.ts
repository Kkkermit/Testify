import { z } from "zod";
import { type AnalyticsProblem } from "./analytics";
import { plainLine } from "./text";

export type GatewayState = "online" | "paused" | "connecting";

export interface BotControlState {
	gateway: GatewayState;
	/** Present once the bot has been online at least once in this process. */
	since: string | null;
	guilds: number;
	/** Websocket round trip in milliseconds, or null while disconnected. */
	pingMs: number | null;
}

export const gatewayAction = z.object({ action: z.enum(["pause", "resume"]) });

export type GatewayAction = z.infer<typeof gatewayAction>;

/** Typed to confirm and compared by the API, so it is a protocol value and never translated. */
export const SHUTDOWN_PHRASE = "shut down";

export const shutdownRequest = z.object({ confirm: z.literal(SHUTDOWN_PHRASE) });

export const BOT_IDENTITY_LIMITS = { minUsername: 2, maxUsername: 32 } as const;

export const botIdentityPatch = z.object({
	username: plainLine(BOT_IDENTITY_LIMITS.minUsername, BOT_IDENTITY_LIMITS.maxUsername),
});

export type BotIdentityPatch = z.infer<typeof botIdentityPatch>;

export const NICKNAME_MAX = 32;

// Null clears it; an empty string is the same intent typed rather than clicked, so it is folded into null.
export const nicknamePatch = z.object({
	nickname: plainLine(0, NICKNAME_MAX)
		.transform((value) => (value === "" ? null : value))
		.nullable(),
});

export type NicknamePatch = z.infer<typeof nicknamePatch>;

export interface GuildNickname {
	nickname: string | null;
	/** False when the bot lacks Change Nickname, so the form explains rather than failing on save. */
	canChange: boolean;
}

export interface OwnerGuildDetail {
	id: string;
	name: string;
	iconUrl: string | null;
	memberCount: number;
	channelCount: number;
	roleCount: number;
	/** Null when Discord has not said, as for a guild joined before this process started. */
	joinedAt: string | null;
	createdAt: string;
	ownerId: string;
	nickname: string | null;
	highestRole: string | null;
	missingPermissions: string[];
	configured: string[];
	/** Commands run there in the last 30 days; null while analytics cannot be read. */
	usage: number | null;
	/** Dashboard screens its managers opened in the last 30 days; null while analytics cannot be read. */
	dashboardViews: number | null;
	analytics: AnalyticsProblem | null;
}
