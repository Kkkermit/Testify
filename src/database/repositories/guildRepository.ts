import { purgeAfk } from "@database/repositories/afkRepository";
import { purgeAntiLink } from "@database/repositories/antiLinkRepository";
import { purgeAppeals } from "@database/repositories/appealRepository";
import { purgeAuditLog } from "@database/repositories/auditLogRepository";
import { purgeAutoResponders } from "@database/repositories/autoResponderRepository";
import { purgeAutoRoles } from "@database/repositories/autoRoleRepository";
import { purgeBirthdays } from "@database/repositories/birthdayRepository";
import { purgeFixedStats } from "@database/repositories/botStatsRepository";
import { purgeCaseSettings } from "@database/repositories/caseRepository";
import { purgeCasino } from "@database/repositories/casinoRepository";
import { purgeCasinoStats } from "@database/repositories/casinoStatsRepository";
import { purgeCommandToggles } from "@database/repositories/commandToggleRepository";
import { purgeCounting } from "@database/repositories/countingRepository";
import { purgeDashboardAccess } from "@database/repositories/dashboardAccessRepository";
import { purgeGoodbye } from "@database/repositories/goodbyeRepository";
import { purgeHoneypot } from "@database/repositories/honeypotRepository";
import { purgeIdeas } from "@database/repositories/ideaRepository";
import { purgeInvites } from "@database/repositories/inviteRepository";
import { purgeWarnLadder } from "@database/repositories/moderationRepository";
import { purgeModmail } from "@database/repositories/modmailRepository";
import { purgeMusicSettings } from "@database/repositories/musicSettingsRepository";
import { purgePrefix } from "@database/repositories/prefixRepository";
import { purgeRaidSettings } from "@database/repositories/raidRepository";
import { purgeRoleMenus } from "@database/repositories/roleMenuRepository";
import { purgeRounds } from "@database/repositories/rouletteRepository";
import { purgeSchedules } from "@database/repositories/scheduledMessageRepository";
import { purgeShopRoles } from "@database/repositories/shopRoleRepository";
import { purgeStarboard } from "@database/repositories/starboardRepository";
import { purgeSticky } from "@database/repositories/stickyRepository";
import { purgeTempVoice } from "@database/repositories/tempVoiceRepository";
import { purgeTreasure } from "@database/repositories/treasureRepository";
import { purgeTuning } from "@database/repositories/tuningRepository";
import { purgeVoiceCounter } from "@database/repositories/voiceCounterRepository";
import { purgeWelcome } from "@database/repositories/welcomeRepository";

/** Deletes every per-guild document when the bot is removed from a server. */
export async function purgeGuild(guildId: string): Promise<void> {
	await Promise.all([
		purgeAfk(guildId),
		purgeAppeals(guildId),
		purgeModmail(guildId),
		purgeInvites(guildId),
		purgeTuning(guildId),
		purgeShopRoles(guildId),
		purgeAutoResponders(guildId),
		purgeSchedules(guildId),
		purgeBirthdays(guildId),
		purgeCaseSettings(guildId),
		purgeRaidSettings(guildId),
		purgeHoneypot(guildId),
		purgeAntiLink(guildId),
		purgeAuditLog(guildId),
		purgeAutoRoles(guildId),
		purgeCounting(guildId),
		purgeSticky(guildId),
		purgeWelcome(guildId),
		purgeGoodbye(guildId),
		purgeVoiceCounter(guildId),
		purgeFixedStats(guildId),
		purgeTreasure(guildId),
		purgePrefix(guildId),
		purgeCommandToggles(guildId),
		purgeMusicSettings(guildId),
		purgeRoleMenus(guildId),
		purgeIdeas(guildId),
		purgeStarboard(guildId),
		purgeTempVoice(guildId),
		purgeCasino(guildId),
		purgeCasinoStats(guildId),
		purgeRounds(guildId),
		purgeWarnLadder(guildId),
		purgeDashboardAccess(guildId),
	]);
}
