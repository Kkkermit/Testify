import { type Guild } from "discord.js";
import { type ComponentInteraction, defineButton } from "@core/button";
import { toError, UserFacingError } from "@core/errors";
import { getVoiceCounter, setVoiceCounter } from "@database/repositories/voiceCounterRepository";
import { requireManageServer } from "@lib/discord";
import {
	recordsSettings,
	syncVoiceCounters,
	VOICESTATS_PANEL_ID,
	voiceStatsPanel,
	type VoiceStatsPanelState,
} from "@lib/settings";

type Counters = Pick<VoiceStatsPanelState, "memberChannelId" | "botChannelId">;

function withStuck(guild: Guild, counters: Counters): VoiceStatsPanelState {
	const chosen = [counters.memberChannelId, counters.botChannelId].filter((id) => id !== null);
	return { ...counters, stuck: chosen.filter((id) => guild.channels.cache.get(id)?.manageable !== true) };
}

export async function voiceStatsState(guild: Guild): Promise<VoiceStatsPanelState> {
	const settings = await getVoiceCounter(guild.id);
	return withStuck(guild, {
		memberChannelId: settings?.memberChannelId ?? null,
		botChannelId: settings?.botChannelId ?? null,
	});
}

function pickedVoice(interaction: ComponentInteraction, other: string | null): string | null {
	const channelId = interaction.isChannelSelectMenu() ? (interaction.values[0] ?? null) : null;
	if (channelId !== null && channelId === other) {
		throw new UserFacingError("That channel already shows the other count.");
	}
	return channelId;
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

			const state = await voiceStatsState(guild);
			let next: VoiceStatsPanelState = state;
			let note: string | undefined;

			switch (context.action) {
				case "members":
					next = withStuck(guild, { ...state, memberChannelId: pickedVoice(interaction, state.botChannelId) });
					break;
				case "bots":
					next = withStuck(guild, { ...state, botChannelId: pickedVoice(interaction, state.memberChannelId) });
					break;
				case "refresh":
					note = "Updating now. Discord may hold a rename back for up to ten minutes.";
					break;
				case "off":
					next = { memberChannelId: null, botChannelId: null };
					note = "Counters removed. The channel names stay as they are.";
					break;
				default:
					return;
			}

			if (next !== state) {
				await setVoiceCounter(guild.id, { memberChannelId: next.memberChannelId, botChannelId: next.botChannelId });
			}
			await interaction.update(
				voiceStatsPanel({ ...next, ...(note !== undefined ? { note } : {}) }, interaction.user.id),
			);

			// Discord can hold a rename for ten minutes, which nothing else here should wait for.
			void syncVoiceCounters(context.client, guild).catch((error: unknown) => {
				context.client.logger.warn(
					{ err: toError(error), guildId: guild.id },
					"[MEMBER_COUNT] Could not bring the counter channels up to date.",
				);
			});
		},
	}),
);
