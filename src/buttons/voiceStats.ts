import { type Guild } from "discord.js";
import { defineButton } from "@core/button";
import { getVoiceCounter } from "@database/repositories/voiceCounterRepository";
import { requireManageServer } from "@lib/discord";
import {
	recordsSettings,
	refreshVoiceCounters,
	saveVoiceCounters,
	VOICESTATS_PANEL_ID,
	voiceStatsPanel,
	type VoiceStatsPanelState,
} from "@lib/settings";
import { type VoiceStatsPatch } from "@testify/shared";

export async function voiceStatsState(guild: Guild): Promise<VoiceStatsPanelState> {
	const settings = await getVoiceCounter(guild.id);
	const memberChannelId = settings?.memberChannelId ?? null;
	const botChannelId = settings?.botChannelId ?? null;
	const stuck = [memberChannelId, botChannelId]
		.filter((id) => id !== null)
		.filter((id) => guild.channels.cache.get(id)?.manageable !== true);
	return { memberChannelId, botChannelId, stuck };
}

export default recordsSettings(
	["settings.voice-stats"],
	defineButton({
		id: VOICESTATS_PANEL_ID,
		ownerOnly: true,

		async run(interaction, context) {
			const guild = interaction.guild;
			if (guild === null || !interaction.isMessageComponent()) return;

			requireManageServer(interaction, "change the voice counters");

			const picked = interaction.isChannelSelectMenu() ? (interaction.values[0] ?? null) : null;
			const save = (patch: VoiceStatsPatch): Promise<void> => saveVoiceCounters(context.client, guild, patch);
			let note: string | undefined;

			switch (context.action) {
				case "members":
					await save({ memberChannelId: picked });
					break;
				case "bots":
					await save({ botChannelId: picked });
					break;
				case "refresh":
					refreshVoiceCounters(context.client, guild);
					note = "Updating now. Discord may hold a rename back for up to ten minutes.";
					break;
				case "off":
					await save({ memberChannelId: null, botChannelId: null });
					note = "Counters removed. The channel names stay as they are.";
					break;
				default:
					return;
			}

			const state = await voiceStatsState(guild);
			await interaction.update(
				voiceStatsPanel({ ...state, ...(note === undefined ? {} : { note }) }, interaction.user.id),
			);
		},
	}),
);
