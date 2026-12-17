import { arch, type as osType, cpus, freemem, platform, totalmem } from "node:os";
import { version as djsVersion } from "discord.js";
import { instanceConfig } from "@config/instance";
import { botName } from "@core/brand";
import { type TestifyClient } from "@core/client";
import { defineCommand, type CommandInput } from "@core/command";
import { partnerButton, partnerLink, partnerNote, projectLinkButtons } from "@lib/bot";
import { embed, reply, row } from "@lib/discord";
import { discordTime, formatBytes, formatUptime } from "@lib/format";
import { reachFields } from "@lib/info";

async function showUptime(interaction: CommandInput, client: TestifyClient): Promise<void> {
	await reply(interaction, {
		embeds: [
			embed({
				category: "info",
				title: "Uptime",
				description: [
					`**Process** ${formatUptime(client.startedAt)}`,
					`**Gateway** ${client.uptime === null ? "not connected" : formatUptime(Date.now() - client.uptime)}`,
					`**Started** ${discordTime(client.startedAt, "R")}`,
				].join("\n"),
			}),
		],
	});
}

async function showSpecs(interaction: CommandInput, client: TestifyClient): Promise<void> {
	const usage = process.memoryUsage();
	const cpu = cpus()[0];

	await reply(interaction, {
		embeds: [
			embed({
				category: "info",
				title: "Hardware and runtime",
				fields: [
					{ name: "Platform", value: `${osType()} (${platform()} ${arch()})`, inline: true },
					{ name: "CPU", value: cpu?.model.trim() ?? "Unknown", inline: true },
					{ name: "Cores", value: String(cpus().length), inline: true },
					{ name: "Heap used", value: formatBytes(usage.heapUsed), inline: true },
					{ name: "RSS", value: formatBytes(usage.rss), inline: true },
					{
						name: "System memory",
						value: `${formatBytes(totalmem() - freemem())} / ${formatBytes(totalmem())}`,
						inline: true,
					},
					{ name: "Node", value: process.version, inline: true },
					{ name: "discord.js", value: `v${djsVersion}`, inline: true },
					{ name: "Latency", value: `${Math.max(0, Math.round(client.ws.ping))}ms`, inline: true },
				],
			}),
		],
	});
}

async function showInfo(interaction: CommandInput, client: TestifyClient): Promise<void> {
	const partner = partnerLink(client.env, "info");

	await reply(interaction, {
		embeds: [
			embed({
				category: "info",
				title: `About ${botName()}`,
				description: [
					"An open source, multipurpose Discord bot written in TypeScript.",
					...(partner === null ? [] : ["", partnerNote(partner)]),
				].join("\n"),
				fields: [...reachFields(client), { name: "Developer", value: instanceConfig().developer, inline: true }],
				thumbnail: client.user?.displayAvatarURL(),
			}),
		],
		components: [row(...projectLinkButtons(), ...(partner === null ? [] : [partnerButton(partner)]))],
	});
}

export default defineCommand({
	name: "bot",
	description: "Information about the bot itself.",
	category: "info",
	private: true,
	subcommands: [
		{ name: "info", description: "General information about the bot.", run: showInfo },
		{ name: "uptime", description: "How long the bot has been running.", run: showUptime },
		{ name: "specs", description: "Hardware and runtime details.", run: showSpecs },
	],
});
