import { type InteractionEditReplyOptions, type InteractionReplyOptions, MessageFlags } from "discord.js";
import { noteAnswered } from "@core/answered";
import { type ComponentInteraction } from "@core/button";
import { type CommandInput } from "@core/command";
import { type ContainerMessage } from "@lib/discord/discord.types";

export async function reply(interaction: CommandInput, options: InteractionReplyOptions): Promise<void> {
	if (interaction.deferred || interaction.replied) {
		await interaction.editReply(options as InteractionEditReplyOptions);
	} else {
		await interaction.reply(options);
	}
	noteAnswered(interaction);
}

/** Redraws a panel in place, or answers privately when its form was opened from somewhere the panel cannot be edited. */
export async function redrawPanel(interaction: ComponentInteraction, panel: ContainerMessage): Promise<void> {
	if (!interaction.isModalSubmit() || interaction.isFromMessage()) {
		await interaction.update(panel);
	} else {
		await interaction.reply({ ...panel, flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral });
	}
}

/** Whether the message a press or form came from is ephemeral. */
export function pressedPrivately(interaction: ComponentInteraction): boolean {
	if (interaction.isMessageComponent() || interaction.isFromMessage()) {
		return interaction.message.flags.has(MessageFlags.Ephemeral);
	}
	return true;
}
