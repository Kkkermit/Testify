import { ECONOMY } from "@config/constants";
import { defineButton } from "@core/button";
import { checkOpenControl, refusalText } from "@core/checks";
import { UserFacingError } from "@core/errors";
import { findAccount } from "@database/repositories/economyRepository";
import { activeHeists, finishHeist, HEIST_ID, heistForming, readyAt } from "@lib/economy";
import { discordTime, formatNumber } from "@lib/format";

export default defineButton({
	id: HEIST_ID,

	async run(interaction, context) {
		if (!interaction.isButton()) return;

		// The server is the one pressed in; the one in the custom ID only has to agree with it.
		const guildId = interaction.guildId;
		const state = guildId === null || context.args[0] !== guildId ? undefined : activeHeists().get(guildId);
		if (guildId === null || state === undefined) throw new UserFacingError("That heist has already finished.");

		const refused = await checkOpenControl(context.client, { userId: interaction.user.id, guildId }, "heist");
		if (refused !== null) throw new UserFacingError(refusalText(refused));

		if (context.action === "start") {
			const [, leaderId] = context.args;
			if (leaderId !== interaction.user.id) {
				throw new UserFacingError("Only the person who started the heist can begin it early.");
			}

			await interaction.update({ components: [] });
			context.client.timers.stop(`heist:${guildId}`);
			await finishHeist(guildId, (message) => interaction.followUp({ ...message, allowedMentions: { parse: [] } }));
			return;
		}

		if (context.action !== "join") return;

		if (state.participants.has(interaction.user.id)) throw new UserFacingError("You are already part of this crew.");
		if (state.participants.size >= ECONOMY.heistMaxPlayers) throw new UserFacingError("This crew is already full.");

		const account = await findAccount(guildId, interaction.user.id);
		if (!account || account.wallet < state.stake) {
			throw new UserFacingError(`You need **${formatNumber(state.stake)}** in your wallet to join.`);
		}

		const ready = readyAt(account, "heist");
		if (Date.now() < ready) {
			throw new UserFacingError(`The heat has not died down for you. Try again ${discordTime(ready, "R")}.`);
		}

		// Asked again after the wallet was read, since the heist can play, or the crew fill, meanwhile.
		if (activeHeists().get(guildId) !== state) throw new UserFacingError("That heist has already finished.");
		if (state.participants.size >= ECONOMY.heistMaxPlayers) throw new UserFacingError("This crew is already full.");

		state.participants.add(interaction.user.id);
		await interaction.update({ ...heistForming(state), allowedMentions: { parse: [] } });
	},
});
