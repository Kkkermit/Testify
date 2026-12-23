import { ChannelType, MessageFlags } from "discord.js";
import { strings } from "@config/strings";
import { customId, defineButton } from "@core/button";
import { checkOpenControl, refusalText } from "@core/checks";
import { UserFacingError } from "@core/errors";
import { readerLanguage } from "@core/language";
import { getTicketByChannel, getTicketSetup } from "@database/repositories/ticketRepository";
import { embed, row, successEmbed, userSelect } from "@lib/discord";
import {
	claimTicketFor,
	closeTicket,
	ticketClosing,
	lockTicket,
	canJoinTicket,
	openTicket,
	requireTranscriptPostable,
	TICKET_COMMAND,
	TICKET_ID,
	toggleTicketMember,
} from "@lib/tickets";

export default defineButton({
	id: TICKET_ID,

	async run(interaction, context) {
		const guild = interaction.guild;
		if (!guild) throw new UserFacingError(strings.generic.guildOnly);

		const setup = await getTicketSetup(guild.id, { evenIfOff: context.action !== "open" });
		if (!setup) throw new UserFacingError("The ticket system is not configured in this server.");

		// The panel button is pressed outside any ticket, so it runs before the checks every other action needs.
		if (context.action === "open") {
			if (!interaction.isButton()) return;

			// Anybody may press it, so it passes what every open control does: the pause, the blacklist and `/ticket`'s switch.
			const refused = await checkOpenControl(
				context.client,
				{ userId: interaction.user.id, guildId: guild.id, locale: interaction.locale },
				TICKET_COMMAND,
			);
			if (refused !== null) throw new UserFacingError(refusalText(refused));

			await interaction.deferReply({ flags: MessageFlags.Ephemeral });
			const channel = await openTicket(guild, setup, interaction.user);
			await interaction.editReply({ embeds: [successEmbed(`${strings.ticket.created} ${channel.toString()}`)] });
			return;
		}

		const ticket = await getTicketByChannel(interaction.channelId ?? "");
		if (!ticket) throw new UserFacingError("This is not a ticket channel.");

		const channel = interaction.channel;
		if (channel?.type !== ChannelType.GuildText) throw new UserFacingError(strings.ticket.error);

		const member = await guild.members.fetch(interaction.user.id).catch(() => null);
		const isHandler = member?.roles.cache.has(setup.handlerRoleId) === true;

		if (!isHandler && ticket.ownerId !== interaction.user.id) {
			throw new UserFacingError(strings.ticket.noPermissions);
		}

		// Only the handler role may act on somebody else's ticket; the owner gets close and nothing more.
		const requireHandler = (): void => {
			if (!isHandler) throw new UserFacingError(strings.ticket.noPermissions);
		};

		switch (context.action) {
			case "lock":
			case "unlock": {
				requireHandler();
				const locking = context.action === "lock";
				await lockTicket(channel, ticket, locking);
				await interaction.reply({ embeds: [successEmbed(locking ? strings.ticket.locked : strings.ticket.unlocked)] });
				return;
			}

			case "claim":
				requireHandler();
				await claimTicketFor(ticket, interaction.user.id);
				await interaction.reply({
					embeds: [successEmbed(`${strings.ticket.claimed} ${interaction.user.toString()}.`)],
				});
				return;

			case "members": {
				requireHandler();
				await interaction.reply({
					embeds: [embed({ category: "tickets", description: strings.ticket.manageMenuTitle })],
					components: [
						row(
							userSelect({
								id: customId(TICKET_ID, "toggle-member"),
								placeholder: strings.ticket.manageMenuTitle,
							}),
						),
					],
					flags: MessageFlags.Ephemeral,
				});
				return;
			}

			case "toggle-member": {
				if (!interaction.isUserSelectMenu()) return;
				requireHandler();

				const userId = interaction.values[0];
				if (userId === undefined) return;
				if (!canJoinTicket(ticket, interaction.users.get(userId), interaction.members.has(userId))) {
					throw new UserFacingError(strings.ticket.cannotAdd);
				}

				const change = await toggleTicketMember(channel, ticket, userId);
				await interaction.update({
					embeds: [
						successEmbed(
							`<@${userId}> ${change === "removed" ? strings.ticket.memberRemoved : strings.ticket.memberAdded}`,
						),
					],
					components: [],
				});
				return;
			}

			case "close":
				if (ticketClosing(channel.id)) throw new UserFacingError(strings.ticket.alreadyClosing);
				await requireTranscriptPostable(context.client, setup, readerLanguage(interaction));
				await interaction.reply({
					embeds: [
						embed({
							category: "tickets",
							title: strings.ticket.closingTitle,
							description: strings.ticket.closingDescription,
						}),
					],
				});
				await closeTicket(context.client, setup, ticket, channel, interaction.user);
				return;

			default:
				return;
		}
	},
});
