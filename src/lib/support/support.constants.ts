import { type SupportTopic } from "@testify/shared";

export const SUPPORT_PANEL_ID = "support";

/** Each topic's name in Discord and on the guides page the server writes, which are English as the articles are. */
export const SUPPORT_TOPIC_LABELS: Record<SupportTopic, string> = {
	"getting-started": "Getting started",
	dashboard: "Using the dashboard",
	setup: "Setting up features",
	moderation: "Moderation",
	community: "Economy, games and fun",
	music: "Music",
	troubleshooting: "Fixing problems",
	commands: "Command reference",
};
