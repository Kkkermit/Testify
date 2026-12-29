import { DAY_MS, HOUR_MS, MINUTE_MS, SECOND_MS } from "@testify/shared";

export { DAY_MS, HOUR_MS, MINUTE_MS, SECOND_MS, WEEK_MS } from "@testify/shared";

export const ECONOMY_COOLDOWNS = {
	daily: DAY_MS,
	work: 3 * HOUR_MS,
	rob: HOUR_MS,
	heist: 3 * HOUR_MS,
	beg: 5 * MINUTE_MS,
	fish: 4 * HOUR_MS,
	hunt: 6 * HOUR_MS,
} as const;

export type EconomyCooldownKey = keyof typeof ECONOMY_COOLDOWNS;

/** The account field each cooldown is counted from. */
export const ECONOMY_COOLDOWN_FIELDS = {
	daily: "lastDaily",
	work: "lastWorked",
	rob: "lastRobbed",
	heist: "lastHeist",
	beg: "lastBegged",
	fish: "lastFished",
	hunt: "lastHunted",
} as const satisfies Record<EconomyCooldownKey, string>;

export const ECONOMY = {
	startingWallet: 500,
	startingBank: 0,
	dailyBase: 250,
	dailyStreakBonus: 50,
	dailyStreakCap: 30,
	workMinPay: 150,
	workMaxPay: 600,
	shiftsPerLevel: 10,
	jobMaxLevel: 10,
	jobLevelBonus: 0.1,
	bankUpgradeMax: 10,
	bankUpgradeCovers: 50_000,
	bankInterestPerDay: 0.01,
	begMin: 0,
	begMax: 120,
	robMinTargetWallet: 100,
	robSuccessChance: 0.4,
	robFinePercent: 0.15,
	heistMinPlayers: 2,
	heistMaxPlayers: 5,
	heistJoinWindowMs: 60 * SECOND_MS,
	transferMin: 1,
} as const;

export const LEVELLING = {
	xpPerMessageMin: 5,
	xpPerMessageMax: 15,
	messageCooldownMs: 60 * SECOND_MS,
	/** XP required to reach `level` from zero. */
	xpForLevel: (level: number): number => level * level * 100,
} as const;

export const INTERVALS = {
	presenceRotationMs: 30 * SECOND_MS,
	lotteryCheckMs: MINUTE_MS,
	insightsFlushMs: MINUTE_MS,
	commandLogFlushMs: 5 * SECOND_MS,
	softbanCheckMs: MINUTE_MS,
	reminderCheckMs: 30 * SECOND_MS,
	scheduledMessageCheckMs: 30 * SECOND_MS,
	birthdayCheckMs: HOUR_MS,
	tempVoiceSweepMs: 10 * MINUTE_MS,
	noticeAckSweepMs: 15 * MINUTE_MS,
	fixedStatsRefreshMs: 5 * MINUTE_MS,
	passiveIncomeMs: HOUR_MS,
	offlineCheckMs: HOUR_MS,
} as const;

export const CACHE = {
	guildSettingsTtlMs: 5 * MINUTE_MS,
	guildSettingsMaxEntries: 5_000,
	blacklistTtlMs: MINUTE_MS,
} as const;

export const LIMITS = {
	/** Discord hard limits. */
	customIdLength: 100,
	messageContent: 2_000,
	embedDescription: 4_096,
	embedFieldValue: 1_024,
	embedTitle: 256,
	/** Title, description, fields, author and footer together. */
	embedTotal: 6_000,
	bulkDeleteMax: 100,
	bulkDeleteMin: 1,
	externalApiTimeoutMs: 10 * SECOND_MS,
} as const;

export const TICKET = {
	namePrefix: "ticket-",
	closeDelayMs: 5 * SECOND_MS,
} as const;

export { TREASURE_DEFAULTS } from "@testify/shared";

export const COUNTING_DEFAULT_MAX = 1_000_000;

export const ANALYTICS = {
	/** What the owner's list of servers counts commands and dashboard use over. */
	defaultWindowDays: 30,
} as const;

/** How long the record of who changed what, on the dashboard or with a command, is kept. */
export const AUDIT = { retentionDays: 90 } as const;

export const AFK = {
	maxNote: 100,
	/** A note its member never came back to clear is deleted after this many days. */
	keepDays: 30,
	/** How often one channel is told that the same member is away. */
	noticeEveryMs: MINUTE_MS,
	/** How long the notice stays up before it tidies itself away. */
	noticeShowsMs: 30 * SECOND_MS,
} as const;
