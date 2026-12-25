import { randomInt } from "node:crypto";
import { z } from "zod";
import { MINUTE_MS } from "@config/constants";
import { botName } from "@core/brand";
import { defineCommand } from "@core/command";
import { UserFacingError } from "@core/errors";
import { ageRestricted, embed, reply } from "@lib/discord";
import { formatNumber } from "@lib/format";
import { fetchJson, TimedCache } from "@lib/infra";

const listingSchema = z.object({
	data: z.object({
		children: z.array(
			z.object({
				data: z.object({
					title: z.string(),
					url: z.string(),
					permalink: z.string(),
					ups: z.number().default(0),
					num_comments: z.number().default(0),
					over_18: z.boolean().default(false),
					is_video: z.boolean().default(false),
					subreddit_name_prefixed: z.string(),
				}),
			}),
		),
	}),
});

type Post = z.infer<typeof listingSchema>["data"]["children"][number]["data"];

/** What is hot barely moves in ten minutes, so everybody asking in that time is picked one from the same list. */
const listings = new TimedCache<Post[]>(10 * MINUTE_MS);

async function hotPictures(subreddit: string): Promise<Post[]> {
	const listing = await fetchJson("reddit", `https://www.reddit.com/r/${subreddit}/hot.json`, listingSchema, {
		query: { limit: 60 },
		headers: { "User-Agent": `${botName()} Discord bot` },
	});
	return listing.data.children
		.map((child) => child.data)
		.filter((post) => !post.is_video && /\.(png|jpe?g|gif|webp)$/i.test(post.url));
}

const SUBREDDITS = ["memes", "dankmemes", "me_irl", "wholesomememes", "ProgrammerHumor"] as const;

export default defineCommand({
	name: "meme",
	description: "Fetches a random meme from Reddit.",
	category: "community",
	cooldown: 5_000,
	options: [
		{
			name: "subreddit",
			description: "Which subreddit to pull from.",
			type: "string",
			choices: SUBREDDITS.map((name) => ({ name, value: name })),
		},
	],

	async run(interaction) {
		await interaction.deferReply();

		const subreddit =
			interaction.options.getString("subreddit") ?? SUBREDDITS[randomInt(SUBREDDITS.length)] ?? SUBREDDITS[0];

		const nsfwAllowed = ageRestricted(interaction.channel);
		const posts = (await listings.get(subreddit, () => hotPictures(subreddit))).filter(
			(post) => nsfwAllowed || !post.over_18,
		);

		const post = posts.length === 0 ? undefined : posts[randomInt(posts.length)];
		if (!post) throw new UserFacingError("I could not find a suitable meme just now. Try again.");

		await reply(interaction, {
			embeds: [
				embed({
					category: "community",
					title: post.title,
					url: `https://reddit.com${post.permalink}`,
					image: post.url,
					footer: `${post.subreddit_name_prefixed} \u00b7 \u2b06 ${formatNumber(post.ups)} \u00b7 \u{1f4ac} ${formatNumber(post.num_comments)}`,
				}),
			],
		});
	},
});
