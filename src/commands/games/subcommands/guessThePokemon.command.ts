import { randomInt } from "node:crypto";
import { z } from "zod";
import { defineCommand, inTextChannel } from "@core/command";
import { embed, reply } from "@lib/discord";
import { titleCase } from "@lib/format";
import { fetchJson } from "@lib/infra";

const pokemonSchema = z.object({
	/** The Pokémon's own name: the one beside it carries its form, such as `deoxys-normal`. */
	species: z.object({ name: z.string() }),
	sprites: z.object({
		other: z.object({ "official-artwork": z.object({ front_default: z.string().nullable() }) }).optional(),
		front_default: z.string().nullable(),
	}),
});

/** Letters and digits only, so "Mr. Mime", "mr mime" and "mr-mime" are one answer. */
function plainName(name: string): string {
	return name
		.normalize("NFD")
		.toLowerCase()
		.replace(/[^a-z0-9]/g, "");
}

/** The National Dex count at the time of writing; a miss rerolls. */
const MAX_DEX = 1_025;

export default defineCommand({
	name: "guess-the-pokemon",
	description: "Guess the Pokémon from its artwork.",
	category: "games",
	guildOnly: true,
	cooldown: 15_000,

	async run(interaction) {
		const channel = inTextChannel(interaction);
		await interaction.deferReply();

		const pokemon = await fetchJson(
			"pokeapi",
			`https://pokeapi.co/api/v2/pokemon/${randomInt(1, MAX_DEX + 1)}`,
			pokemonSchema,
		);

		const artwork = pokemon.sprites.other?.["official-artwork"].front_default ?? pokemon.sprites.front_default;
		// The two Nidoran are told apart by a symbol nobody can type.
		const answer = pokemon.species.name.replace(/^(nidoran)-[fm]$/, "$1");

		await reply(interaction, {
			embeds: [
				embed({
					category: "games",
					title: "Who's that Pokémon?",
					description: "You have 30 seconds to guess.",
					...(artwork !== null ? { image: artwork } : {}),
				}),
			],
		});

		const collected = await channel
			.awaitMessages({
				filter: (message) => plainName(message.content) === plainName(answer),
				max: 1,
				time: 30_000,
			})
			.catch(() => null);

		const winner = collected?.first();

		await interaction.followUp({
			embeds: [
				embed({
					category: "games",
					title: winner ? "Correct" : "Time is up",
					description: winner
						? `${winner.author} guessed it \u2014 it was **${titleCase(answer)}**.`
						: `Nobody guessed it. It was **${titleCase(answer)}**.`,
				}),
			],
		});
	},
});
