import { strings } from "@config/strings";
import { defineCommand, inGuild } from "@core/command";
import { UserFacingError } from "@core/errors";
import { emptySlot, requireAccount, updatePet } from "@database/repositories/economyRepository";
import { embed, reply, successEmbed } from "@lib/discord";
import { balancesOf, findPet, isPetRarity, PET_RARITIES, petCondition, petIncome, shopScreen } from "@lib/economy";
import { discordTime, escapeMarkdown, formatNumber, progressBar } from "@lib/format";

const GONE = "Your pet has just been rehomed, so nothing changed.";
const NO_PET = "You do not have a pet yet. Adopt one with `/pet shop`.";

export default defineCommand({
	name: "pet",
	description: "Looks after your pet. Adopt one from the shop.",
	category: "economy",
	guildOnly: true,
	subcommands: [
		{
			name: "shop",
			private: true,
			description: "Browse the pets for sale.",
			options: [
				{
					name: "rarity",
					description: "Which tier to browse.",
					type: "string",
					choices: PET_RARITIES.map((rarity) => ({ name: rarity, value: rarity })),
				},
			],
			async run(interaction) {
				const guild = inGuild(interaction);
				const rarity = interaction.options.getString("rarity") ?? "common";
				const account = await requireAccount(guild.id, interaction.user.id);

				await reply(
					interaction,
					shopScreen(
						{ section: "pets", ...(isPetRarity(rarity) ? { rarity } : {}) },
						balancesOf(account),
						interaction.user.id,
					),
				);
			},
		},
		{
			name: "rename",
			private: true,
			description: "Give your pet a name of your own.",
			options: [{ name: "name", description: "What to call it.", type: "string", required: true, maxLength: 32 }],
			async run(interaction) {
				const guild = inGuild(interaction);
				const account = await requireAccount(guild.id, interaction.user.id);
				const pet = account.pet;
				if (!pet?.petId) throw new UserFacingError(NO_PET);

				const name = interaction.options.getString("name", true).trim();
				if (name.length === 0) throw new UserFacingError("Give your pet an actual name.");

				if (!(await updatePet(guild.id, interaction.user.id, pet.petId, { name }))) throw new UserFacingError(GONE);
				await reply(interaction, {
					embeds: [successEmbed(`${pet.emoji ?? ""} is now called **${escapeMarkdown(name)}**.`)],
				});
			},
		},
		{
			name: "rehome",
			private: true,
			description: "Rehome your pet for half of what you paid.",
			aliases: ["rehome"],
			async run(interaction) {
				const guild = inGuild(interaction);
				const account = await requireAccount(guild.id, interaction.user.id);
				const pet = account.pet;
				if (!pet?.petId) throw new UserFacingError("You do not have a pet to rehome.");

				const species = findPet(pet.petId);
				const refund = Math.floor((species?.price ?? 0) / 2);

				if (!(await emptySlot(guild.id, interaction.user.id, "pet", pet.petId, refund)))
					throw new UserFacingError(GONE);

				await reply(interaction, {
					embeds: [
						successEmbed(
							`${pet.emoji ?? ""} **${escapeMarkdown(pet.name ?? "Your pet")}** has found a new home. You received **${formatNumber(refund)}**.`,
						),
					],
				});
			},
		},
		{
			name: "view",
			description: "Check on your pet.",
			async run(interaction) {
				const guild = inGuild(interaction);
				const account = await requireAccount(guild.id, interaction.user.id);
				const pet = account.pet;
				if (!pet?.petId) throw new UserFacingError(NO_PET);

				const { happiness, hunger, ...status } = petCondition(pet);
				const species = findPet(pet.petId);
				const bonus = species?.incomeBonus ?? 0;
				const paused = `Paused until you ${status.needsFood ? "feed" : "walk"} it`;

				await reply(interaction, {
					embeds: [
						embed({
							category: "economy",
							title: `${pet.emoji ?? ""} ${escapeMarkdown(pet.name ?? "Your pet")}`,
							description: `${status.emoji} **${status.mood}**`,
							fields: [
								{ name: "Species", value: species?.name ?? pet.type ?? "Unknown", inline: true },
								{ name: "Rarity", value: species?.rarity ?? "Unknown", inline: true },
								{
									name: "Income",
									value:
										bonus === 0
											? "None, just for company"
											: petIncome(pet) > 0
												? `**${formatNumber(bonus)}** an hour`
												: paused,
									inline: true,
								},
								{ name: "Happiness", value: `${progressBar(happiness, 100, 12)} ${happiness}%` },
								{ name: "Fullness", value: `${progressBar(hunger, 100, 12)} ${hunger}%` },
								{
									name: "Adopted",
									value: pet.purchasedAt ? discordTime(pet.purchasedAt, "R") : "Unknown",
									inline: true,
								},
							],
						}),
					],
				});
			},
		},
		{
			name: "feed",
			private: true,
			description: "Feed your pet.",
			async run(interaction) {
				const guild = inGuild(interaction);
				const account = await requireAccount(guild.id, interaction.user.id);
				const pet = account.pet;
				if (!pet?.petId) throw new UserFacingError(NO_PET);

				const species = findPet(pet.petId);
				const cost = species?.feedCost ?? 50;

				if (account.wallet < cost) {
					throw new UserFacingError(strings.economy.insufficientWallet(cost - account.wallet));
				}

				const fed = { hunger: 100, lastFed: new Date() };
				if (!(await updatePet(guild.id, interaction.user.id, pet.petId, fed, cost))) {
					throw new UserFacingError("Your pet or your wallet changed while I was doing that, so nothing was taken.");
				}

				await reply(interaction, {
					embeds: [
						successEmbed(
							`You fed ${pet.emoji ?? ""} **${escapeMarkdown(pet.name ?? "your pet")}** for **${formatNumber(cost)}**.`,
						),
					],
				});
			},
		},
		{
			name: "walk",
			private: true,
			description: "Take your pet out and cheer it up.",
			async run(interaction) {
				const guild = inGuild(interaction);
				const account = await requireAccount(guild.id, interaction.user.id);
				const pet = account.pet;
				if (!pet?.petId) throw new UserFacingError(NO_PET);

				const species = findPet(pet.petId);
				const happiness = Math.min(100, petCondition(pet).happiness + (species?.happinessBoost ?? 2) * 10);

				if (!(await updatePet(guild.id, interaction.user.id, pet.petId, { happiness, lastWalked: new Date() }))) {
					throw new UserFacingError(GONE);
				}

				await reply(interaction, {
					embeds: [
						successEmbed(
							`You took ${pet.emoji ?? ""} **${escapeMarkdown(pet.name ?? "your pet")}** out. Happiness is now **${happiness}%**.`,
						),
					],
				});
			},
		},
	],
});
