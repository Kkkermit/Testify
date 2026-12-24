import { getAntiLink, setAntiLink } from "@database/repositories/antiLinkRepository";
import { getAuditLogConfig, setAuditLogConfig } from "@database/repositories/auditLogRepository";
import { createAutoResponder, listAutoResponders } from "@database/repositories/autoResponderRepository";
import { getAutoRoles, setAutoRoles } from "@database/repositories/autoRoleRepository";
import { getBirthdaySettings, saveBirthdaySettings } from "@database/repositories/birthdayRepository";
import { getFixedStats, setFixedStats } from "@database/repositories/botStatsRepository";
import { getCounting, setCounting } from "@database/repositories/countingRepository";
import { getGoodbyeSettings, saveGoodbyeSettings } from "@database/repositories/goodbyeRepository";
import { purgeGuild } from "@database/repositories/guildRepository";
import { getHoneypot, saveHoneypot } from "@database/repositories/honeypotRepository";
import { getPrefixConfig, setPrefix } from "@database/repositories/prefixRepository";
import { getRaidSettings, saveRaidSettings } from "@database/repositories/raidRepository";
import { createSchedule, listSchedules } from "@database/repositories/scheduledMessageRepository";
import { listSticky, setSticky } from "@database/repositories/stickyRepository";
import { getTreasureConfig, saveTreasureConfig } from "@database/repositories/treasureRepository";
import { getVoiceCounter, setVoiceCounter } from "@database/repositories/voiceCounterRepository";
import { getWelcome, saveWelcome } from "@database/repositories/welcomeRepository";
import { DEFAULT_PREFIX } from "@testify/shared";
import { describeWithMongo } from "@tests/helpers/mongo";

const GUILD = "900000000000000001";
const OTHER = "900000000000000002";
const CHANNEL = "400000000000000001";
const ADMIN = "100000000000000001";

async function configure(guildId: string): Promise<void> {
	await Promise.all([
		setPrefix(guildId, "!"),
		setAntiLink(guildId, "ManageMessages"),
		setAuditLogConfig(guildId, CHANNEL, ["all"]),
		setAutoRoles(guildId, ["300000000000000001"]),
		setCounting(guildId, CHANNEL, 100),
		setSticky(guildId, CHANNEL, "Read the rules", 5),
		saveWelcome(guildId, { channelId: CHANNEL, message: "Hello {user}" }),
		setVoiceCounter(guildId, { memberChannelId: CHANNEL }),
		setFixedStats(guildId, CHANNEL, "500000000000000001", ADMIN),
		saveTreasureConfig(guildId, { lastModifiedBy: ADMIN }),
		saveGoodbyeSettings(guildId, { enabled: true, channelId: CHANNEL }, ADMIN),
		createAutoResponder(guildId, { trigger: "rules", match: "word", reply: "Read #rules." }, ADMIN),
		createSchedule(guildId, { channelId: CHANNEL, message: "Hello", repeat: "daily", nextAt: new Date() }, ADMIN),
		saveBirthdaySettings(guildId, { enabled: true, channelId: CHANNEL }, ADMIN),
		saveRaidSettings(guildId, { enabled: true, minAccountAgeMinutes: 10080 }, ADMIN),
		saveHoneypot(guildId, { enabled: true, channelId: CHANNEL }, ADMIN),
	]);
}

async function settingsOf(guildId: string) {
	return {
		prefix: (await getPrefixConfig(guildId)).prefix,
		antiLink: await getAntiLink(guildId),
		auditLog: await getAuditLogConfig(guildId),
		autoRoles: await getAutoRoles(guildId),
		counting: await getCounting(guildId),
		sticky: await listSticky(guildId),
		welcome: await getWelcome(guildId),
		voiceCounter: await getVoiceCounter(guildId),
		botStats: await getFixedStats(guildId),
		treasure: await getTreasureConfig(guildId),
		goodbye: await getGoodbyeSettings(guildId),
		autoResponders: await listAutoResponders(guildId),
		schedules: await listSchedules(guildId),
		birthdays: await getBirthdaySettings(guildId),
		raid: await getRaidSettings(guildId),
		honeypot: await getHoneypot(guildId),
	};
}

describeWithMongo("guildRepository", () => {
	/** Each feature keeps its own collection, so leaving a server has to reach every one of them. */
	it("forgets every setting of the server the bot left", async () => {
		await configure(GUILD);

		await purgeGuild(GUILD);

		expect(await settingsOf(GUILD)).toEqual({
			prefix: DEFAULT_PREFIX,
			antiLink: null,
			auditLog: null,
			autoRoles: null,
			counting: null,
			sticky: [],
			welcome: null,
			voiceCounter: null,
			botStats: null,
			treasure: null,
			goodbye: null,
			autoResponders: [],
			schedules: [],
			birthdays: null,
			raid: null,
			honeypot: null,
		});
	});

	it("reads a welcome background back as the bytes that were saved", async () => {
		const background = { data: Buffer.from("a picture"), contentType: "image/png", name: "sea.png" };

		const saved = await saveWelcome(GUILD, { channelId: CHANNEL, message: "Hello", background });

		expect(saved.background?.data).toEqual(background.data);
		expect((await getWelcome(GUILD))?.background?.data).toEqual(background.data);
	});

	it("leaves every other server alone", async () => {
		await configure(GUILD);
		await configure(OTHER);

		await purgeGuild(GUILD);

		const other = await settingsOf(OTHER);
		expect(other.prefix).toBe("!");
		expect(Object.values(other).every((value) => value !== null && !(Array.isArray(value) && value.length === 0))).toBe(
			true,
		);
	});
});
