import { type ButtonInteraction, MessageFlags } from "discord.js";
import { type ComponentInteraction, defineButton } from "@core/button";
import { checkCasinoPlay, refusalText } from "@core/checks";
import { type TestifyClient } from "@core/client";
import { UserFacingError } from "@core/errors";
import { findRound } from "@database/repositories/rouletteRepository";
import {
	changeChip,
	chipChosenLine,
	clearMyBets,
	openRound,
	parseNumbers,
	placeBets,
	refundLine,
	ROULETTE_ID,
	roundBettingMessage,
	tableView,
	type Seat,
	spinNow,
	spotFromKey,
} from "@lib/casino";
import { modalForm } from "@lib/discord";
import { inOrder } from "@lib/infra";

function seatOf(interaction: ComponentInteraction): Seat | null {
	if (interaction.guildId === null) return null;
	const member = interaction.member;
	const name =
		member !== null && "displayName" in member && typeof member.displayName === "string"
			? member.displayName
			: (interaction.user.globalName ?? interaction.user.username);

	return { guildId: interaction.guildId, userId: interaction.user.id, name };
}

async function admit(client: TestifyClient, seat: Seat): Promise<void> {
	const refused = await checkCasinoPlay(client, seat, "roulette");
	if (refused !== null) throw new UserFacingError(refusalText(refused));
}

/** Tables with a drawing still to start, which will show every press made before it does. */
const toDraw = new Set<string>();

/** Each press is acknowledged before this, since a busy table takes longer to draw than Discord waits for an answer. */
async function redraw(interaction: Pick<ButtonInteraction, "editReply">, roundId: string): Promise<void> {
	if (toDraw.has(roundId)) return;
	toDraw.add(roundId);

	await inOrder(`roulette:${roundId}`, async () => {
		toDraw.delete(roundId);
		const round = await findRound(roundId);
		if (round?.status === "betting") await interaction.editReply(roundBettingMessage(await tableView(round)));
	});
}

export default defineButton({
	id: ROULETTE_ID,

	async run(interaction, context) {
		const seat = seatOf(interaction);
		if (seat === null) return;
		const [roundId = "", spot] = context.args;

		switch (context.action) {
			case "bet": {
				if (!interaction.isButton()) return;
				const bet = spot === undefined ? null : spotFromKey(spot);
				if (bet === null) return;

				await interaction.deferUpdate();
				await admit(context.client, seat);
				await placeBets(context.client, seat, roundId, [bet]);
				await redraw(interaction, roundId);
				return;
			}

			case "num":
				if (!interaction.isButton()) return;
				await interaction.showModal(
					modalForm({
						id: ROULETTE_ID,
						action: "numset",
						args: [roundId],
						title: "Bet on numbers",
						fields: [
							{
								id: "numbers",
								label: "Which numbers? One chip on each.",
								placeholder: "e.g. 17, or 7 17 32",
								maxLength: 60,
							},
						],
					}),
				);
				return;

			case "numset": {
				if (!interaction.isModalSubmit() || !interaction.isFromMessage()) return;
				const numbers = parseNumbers(interaction.fields.getTextInputValue("numbers"));
				if (numbers === null) throw new UserFacingError("Give numbers from 0 to 36, like `17` or `7 17 32`.");

				await interaction.deferUpdate();
				await admit(context.client, seat);
				await placeBets(
					context.client,
					seat,
					roundId,
					numbers.map((number) => ({ kind: "number", number })),
				);
				await redraw(interaction, roundId);
				return;
			}

			case "chip":
				if (!interaction.isButton()) return;
				await interaction.showModal(
					modalForm({
						id: ROULETTE_ID,
						action: "chipset",
						args: [roundId],
						title: "Change your chip",
						fields: [{ id: "chip", label: "How much is each of your chips?", placeholder: "e.g. 250, half or all" }],
					}),
				);
				return;

			case "chipto":
			case "chipset": {
				const amount =
					context.action === "chipto"
						? spot
						: interaction.isModalSubmit()
							? interaction.fields.getTextInputValue("chip")
							: undefined;
				if (amount === undefined) return;
				const { chip, wallet } = await changeChip(seat, roundId, amount);
				await interaction.reply({ content: chipChosenLine(chip, wallet), flags: MessageFlags.Ephemeral });
				return;
			}

			case "spin": {
				if (!interaction.isButton()) return;
				// The spin edits the message through the channel, so the press is only acknowledged here.
				await interaction.deferUpdate();
				await spinNow(context.client, seat, roundId);
				return;
			}

			case "clear": {
				if (!interaction.isButton()) return;
				await interaction.deferUpdate();
				const { refunded } = await clearMyBets(seat, roundId);
				await redraw(interaction, roundId);
				await interaction.followUp({ content: refundLine(refunded), flags: MessageFlags.Ephemeral });
				return;
			}

			case "again": {
				if (!interaction.isButton()) return;
				const [chipArg = "", access, hostId] = context.args;
				const chip = Number(chipArg);
				if (!Number.isSafeInteger(chip) || chip <= 0) return;
				const isPrivate = access === "private";
				if (isPrivate && hostId !== seat.userId) {
					throw new UserFacingError("That was a private table. Open your own with `/casino roulette`.");
				}

				await interaction.deferUpdate();
				await admit(context.client, seat);
				const round = await openRound(
					{ guildId: seat.guildId, channelId: interaction.channelId, messageId: interaction.message.id },
					{ userId: seat.userId, name: seat.name, private: isPrivate },
					chip,
				);
				if (round === null) throw new UserFacingError("A new round is already starting here.");
				await redraw(interaction, String(round._id));
				return;
			}

			default:
				return;
		}
	},
});
