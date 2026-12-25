import QuickChart from "quickchart-js";
import { defineCommand, inGuild } from "@core/command";
import { embed, reply } from "@lib/discord";
import { escapeMarkdown, formatNumber } from "@lib/format";
import { readMemberCounts } from "@lib/info";

const COLOURS = ["#36a2eb", "#ffce56", "#ff6384", "#cc65fe", "#66ff99"];

export default defineCommand({
	name: "member-count",
	description: "Charts the member breakdown for this server.",
	category: "info",
	private: true,
	guildOnly: true,
	cooldown: 10_000,
	options: [
		{
			name: "chart-type",
			description: "How to display the chart.",
			type: "string",
			choices: [
				{ name: "bar", value: "bar" },
				{ name: "pie", value: "pie" },
				{ name: "doughnut", value: "doughnut" },
			],
		},
	],

	async run(interaction) {
		const guild = inGuild(interaction);

		await interaction.deferReply();

		const chartType = interaction.options.getString("chart-type") ?? "bar";
		const { total, people, bots, joinedDay, joinedWeek } = await readMemberCounts(guild);

		const counts = [
			["People", people],
			["Bots", bots],
			["Joined 24h", joinedDay],
			["Joined 7d", joinedWeek],
			["Total", total],
		] as const;
		// A slice is part of the whole, which the newest members and the total are not.
		const shown = chartType === "bar" ? counts : counts.slice(0, 2);

		const chart = new QuickChart()
			.setConfig({
				type: chartType,
				data: {
					labels: shown.map(([label]) => label),
					datasets: [{ label: "Members", data: shown.map(([, value]) => value), backgroundColor: COLOURS }],
				},
			})
			.setWidth(600)
			.setHeight(340)
			.setBackgroundColor("#151515");

		await reply(interaction, {
			embeds: [
				embed({
					category: "info",
					title: `Member count for ${escapeMarkdown(guild.name)}`,
					description: [
						`**Total** ${formatNumber(total)}`,
						`**People** ${formatNumber(people)}`,
						`**Bots** ${formatNumber(bots)}`,
						`**Joined in the last 24h** ${formatNumber(joinedDay)}`,
						`**Joined in the last 7 days** ${formatNumber(joinedWeek)}`,
					].join("\n"),
					image: chart.getUrl(),
				}),
			],
		});
	},
});
