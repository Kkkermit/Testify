/** Module-level caches the harness empties between tests, so no test inherits another's state. */
const RESETS: readonly (readonly [module: string, name: string])[] = [
	["@api/routes/guildBackup", "clearProgramReports"],
	["@api/routes/status", "forgetStatus"],
	["@config/env", "resetEnv"],
	["@config/instance", "resetInstance"],
	["@core/checks", "clearCooldowns"],
	["@database/repositories/afkRepository", "clearAfkCache"],
	["@database/repositories/auditLogRepository", "clearAuditLogCache"],
	["@database/repositories/autoResponderRepository", "clearAutoResponderCache"],
	["@database/repositories/blacklistRepository", "clearBlacklistCache"],
	["@database/repositories/honeypotRepository", "clearHoneypotCache"],
	["@database/repositories/inviteRepository", "clearInviteCache"],
	["@database/repositories/modmailRepository", "clearModmailCache"],
	["@database/repositories/noticeRepository", "clearNoticeCache"],
	["@database/repositories/prefixRepository", "clearPrefixCache"],
	["@database/repositories/raidRepository", "clearRaidCache"],
	["@database/repositories/treasureRepository", "clearTreasureCache"],
	["@database/repositories/tuningRepository", "clearTuningCache"],
	["@lib/appeals/appealActions.util", "clearListedBans"],
	["@lib/bot/performance.util", "resetCommandTimes"],
	["@lib/infra/serviceHealth.util", "resetServiceHealth"],
	["@lib/invites/inviteTracker.util", "clearInviteSnapshots"],
	["@lib/moderation/auditActs.util", "clearAuditActs"],
	["@lib/moderation/auditLogActions.util", "clearAuditTests"],
	["@lib/modmail/messageReport.util", "clearReports"],
	["@lib/modmail/modmailActions.util", "clearModmailOffers"],
	["@lib/notices/noticeActions.util", "clearNoticeHints"],
	["@lib/support/supportDesk.util", "resetSupportDesk"],
];

beforeEach(() => {
	for (const [module, name] of RESETS) {
		// Only a module this suite loaded can hold state; loading the rest just to empty them cost most of a second.
		const loaded = require.cache[require.resolve(module)]?.exports as Record<string, unknown> | undefined;
		if (loaded === undefined) continue;

		// A renamed reset would otherwise stop running without anybody noticing, and tests would share state.
		const reset = loaded[name];
		if (typeof reset !== "function") throw new Error(`${module} no longer exports ${name}; update tests/setup.ts.`);
		(reset as () => void)();
	}
});

jest.setTimeout(20_000);

/** Walking every route once asked GitHub three questions a run, so a test answers for the internet or is refused it. */
const nodeFetch = globalThis.fetch;
globalThis.fetch = async (input, init) => {
	const { hostname } = new URL(input instanceof Request ? input.url : input);
	if (["127.0.0.1", "localhost", "[::1]"].includes(hostname)) return nodeFetch(input, init);
	throw new TypeError(`A test tried to reach ${hostname}. Stub \`fetch\` instead.`);
};
