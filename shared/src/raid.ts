import { z } from "zod";
import { MINUTE_MS } from "./durations";
import { snowflake } from "./schemas";

export const RAID_LIMITS = {
	/** 28 days, Discord's longest timeout, so a hold always lasts until the account is old enough. */
	maxAccountAgeMinutes: 28 * 24 * 60,
	minSpikeJoins: 3,
	maxSpikeJoins: 100,
	minSpikeMinutes: 1,
	maxSpikeMinutes: 60,
	/** A spike that goes on is reported again after this long, rather than once a join. */
	alertEveryMinutes: 10,
	listed: 10,
} as const;

export const DEFAULT_RAID = {
	enabled: false,
	alertChannelId: null,
	pingRoleId: null,
	minAccountAgeMinutes: 0,
	spikeJoins: 10,
	spikeMinutes: 1,
} as const;

export interface RaidSettings {
	enabled: boolean;
	alertChannelId: string | null;
	pingRoleId: string | null;
	/** 0 holds nobody back. */
	minAccountAgeMinutes: number;
	spikeJoins: number;
	spikeMinutes: number;
}

export interface RaidOverview extends RaidSettings {
	canSend: boolean;
	/** False when the bot lacks Moderate Members, which a hold is a timeout under. */
	canHold: boolean;
	/** False when the role is not mentionable and the bot cannot mention it anyway. */
	canPing: boolean;
}

export const raidPatch = z
	.object({
		enabled: z.boolean().optional(),
		alertChannelId: snowflake.nullable().optional(),
		pingRoleId: snowflake.nullable().optional(),
		minAccountAgeMinutes: z.number().int().min(0).max(RAID_LIMITS.maxAccountAgeMinutes).optional(),
		spikeJoins: z.number().int().min(RAID_LIMITS.minSpikeJoins).max(RAID_LIMITS.maxSpikeJoins).optional(),
		spikeMinutes: z.number().int().min(RAID_LIMITS.minSpikeMinutes).max(RAID_LIMITS.maxSpikeMinutes).optional(),
	})
	.refine((patch) => Object.values(patch).some((value) => value !== undefined), "nothing to change");

export type RaidPatch = z.infer<typeof raidPatch>;

/** Raid protection with neither a minimum age nor an alert channel would be on and do nothing. */
export function raidHasWork(settings: Pick<RaidSettings, "minAccountAgeMinutes" | "alertChannelId">): boolean {
	return settings.minAccountAgeMinutes > 0 || settings.alertChannelId !== null;
}

/** Whole minutes, rounded down, since a snowflake's timestamp. */
export function accountAgeMinutes(createdAt: number, now: number): number {
	return Math.max(0, Math.floor((now - createdAt) / MINUTE_MS));
}
