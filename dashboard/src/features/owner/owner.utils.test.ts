import { screenLabel } from "@/features/owner/owner.utils";
import { i18next } from "@/i18n";

/** The usage panels named screens in English built from the route, whatever language the owner reads in. */
it("names a screen as the sidebar does, in the reader's language, and a page inside one by its parent", async () => {
	await i18next.loadLanguages("de");
	const t = i18next.getFixedT("de");

	expect(screenLabel("/guilds/:guildId/levelling", t)).toBe("Level");
	expect(screenLabel("/guilds/:guildId/members/:userId", t)).toBe("Mitglieder");
	expect(screenLabel("/guilds/:guildId", t)).toBe("Übersicht");
	expect(screenLabel("/account", t)).toBe(t("nav.account"));
	expect(screenLabel("/nowhere/known", t)).toBe("/nowhere/known");
});
