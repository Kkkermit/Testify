import { PermissionFlagsBits } from "discord.js";
import { instanceConfig } from "@config/instance";
import { defineButton } from "@core/button";
import { UserFacingError } from "@core/errors";
import { getPrefixConfig, setPrefix, setPrefixEnabled } from "@database/repositories/prefixRepository";
import { modalForm, redrawPanel } from "@lib/discord";
import { inlineCode } from "@lib/format";
import {
	checkPrefix,
	PREFIX_LIMITS,
	PREFIX_PANEL_ID,
	prefixPanel,
	type PrefixPanelState,
	recordsSettings,
} from "@lib/settings";

export async function prefixState(guildId: string): Promise<PrefixPanelState> {
	return getPrefixConfig(guildId);
}

export default recordsSettings(
	["settings.prefix"],
	defineButton({
		id: PREFIX_PANEL_ID,
		ownerOnly: true,

		async run(interaction, context) {
			if (interaction.guild === null) return;

			if (interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild) !== true) {
				throw new UserFacingError("You need the Manage Server permission to change the prefix.");
			}

			const guildId = interaction.guild.id;
			const ownerId = interaction.user.id;
			const state = await prefixState(guildId);

			const show = async (next: PrefixPanelState, note?: string): Promise<void> => {
				await redrawPanel(interaction, prefixPanel({ ...next, ...(note !== undefined ? { note } : {}) }, ownerId));
			};

			switch (context.action) {
				case "edit": {
					if (!interaction.isMessageComponent()) return;

					await interaction.showModal(
						modalForm({
							id: PREFIX_PANEL_ID,
							action: "save",
							args: [ownerId],
							title: "Text command prefix",
							fields: [
								{
									id: "prefix",
									label: `Up to ${PREFIX_LIMITS.maxLength} characters, no spaces`,
									value: state.prefix,
									maxLength: PREFIX_LIMITS.maxLength,
								},
							],
						}),
					);
					return;
				}

				case "save": {
					if (!interaction.isModalSubmit()) return;

					const parsed = checkPrefix(interaction.fields.getTextInputValue("prefix"));
					if (!parsed.ok) throw new UserFacingError(parsed.reason);

					await setPrefix(guildId, parsed.value);
					await show({ ...state, prefix: parsed.value }, `Commands now start with \`${parsed.value}\`.`);
					return;
				}

				case "toggle": {
					const isEnabled = !state.isEnabled;

					await setPrefixEnabled(guildId, isEnabled);
					await show({ ...state, isEnabled }, isEnabled ? undefined : "Only slash commands work now.");
					return;
				}

				case "reset": {
					await setPrefix(guildId, instanceConfig().defaultPrefix);
					await show(
						{ ...state, prefix: instanceConfig().defaultPrefix },
						`Back to ${inlineCode(instanceConfig().defaultPrefix)}.`,
					);
					return;
				}

				default:
					return;
			}
		},
	}),
);
