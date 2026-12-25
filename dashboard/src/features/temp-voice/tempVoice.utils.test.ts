import { TEMP_VOICE_LIMITS } from "@testify/shared";
import { nameTemplateFrom, tempVoiceSummary } from "@/features/temp-voice/tempVoice.utils";
import { i18next } from "@/i18n";

describe("nameTemplateFrom", () => {
	it("refuses an empty pattern and one past the length the API takes", () => {
		expect(nameTemplateFrom("   ")).toBeNull();
		expect(nameTemplateFrom("x".repeat(TEMP_VOICE_LIMITS.maxTemplate))).toHaveLength(TEMP_VOICE_LIMITS.maxTemplate);
		expect(nameTemplateFrom("x".repeat(TEMP_VOICE_LIMITS.maxTemplate + 1))).toBeNull();
	});
});

describe("tempVoiceSummary", () => {
	const t = i18next.getFixedT("en");

	/** The page opens with this, so a lobby that makes nothing must never read as working. */
	it("says what joining the lobby does, or that there is no lobby", () => {
		expect(tempVoiceSummary({ enabled: true, lobbyChannelId: null }, "Lobby", t)).toBe(
			"Join to create has no lobby yet, so nobody gets a voice channel of their own.",
		);
		expect(tempVoiceSummary({ enabled: false, lobbyChannelId: "1" }, "Lobby", t)).toBe(
			"Join to create is off. Turned on, joining Lobby gives each member a voice channel of their own.",
		);
		expect(tempVoiceSummary({ enabled: true, lobbyChannelId: "1" }, "Lobby", t)).toBe(
			"Joining Lobby gives each member a voice channel of their own, deleted once it empties.",
		);
	});
});
