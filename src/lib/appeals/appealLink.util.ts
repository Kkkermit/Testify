import { type APIEmbedField, type Guild } from "discord.js";
import { type TestifyClient } from "@core/client";
import { getAppealSettings } from "@database/repositories/appealRepository";
import { dashboardLink } from "@lib/bot/dashboard.util";

/** Appeals are only ever written on the dashboard, so a bot without one cannot take them. */
export function takesAppeals(client: TestifyClient): boolean {
	return client.env.DASHBOARD_ENABLED && !client.featuresOff.has("appeals");
}

async function appealLink(client: TestifyClient, guildId: string): Promise<string | null> {
	const link = takesAppeals(client) ? dashboardLink(client.env, "/appeals") : null;
	if (link === null) return null;

	const settings = await getAppealSettings(guildId);
	return settings?.enabled === true && settings.channelId !== null ? link : null;
}

export async function appealFields(guild: Guild): Promise<APIEmbedField[]> {
	const link = await appealLink(guild.client as TestifyClient, guild.id);
	return link === null ? [] : [{ name: "Appeal", value: `Sign in at ${link} to ask for the ban to be lifted.` }];
}
