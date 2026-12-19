import {
	type AutoResponderList,
	type ScheduledMessageList,
	type BotStatsSettings,
	type MemberCounts,
	type OpenTicketList,
	type StickyList,
	type TempVoiceSettings,
	type TicketSettings,
	type TranscriptList,
	type TranscriptView,
} from "@testify/shared";

export const ticketSettings: TicketSettings = {
	enabled: true,
	panelChannelId: "400000000000000001",
	categoryId: "400000000000000005",
	transcriptChannelId: "400000000000000002",
	staffRoleId: "300000000000000003",
	description: "Press the button below and we will be with you shortly.",
	buttonLabel: "Create ticket",
	posted: true,
	openTickets: 3,
};

export const openTickets: OpenTicketList = {
	canClose: true,
	tickets: [
		{
			channelId: "400000000000000020",
			channelName: "ticket-a1b2c3",
			ticketId: "a1b2c3",
			ownerId: "100000000000000002",
			ownerName: "kate",
			claimedById: "100000000000000001",
			claimedByName: "someone",
			isLocked: false,
			openedAt: "2026-10-24T09:00:00.000Z",
		},
	],
};

/** A closed ticket's transcript, with the markdown, mentions, replies, files and cards a real one carries. */
export const transcriptView: TranscriptView = {
	summary: {
		id: "65f0a1b2c3d4e5f601234567",
		ticketId: "d4e5f6",
		ownerId: "100000000000000002",
		ownerName: "kate",
		claimedByName: "someone",
		closedByName: "someone",
		closedAt: "2026-10-25T11:30:00.000Z",
		messageCount: 5,
		channelId: "400000000000000002",
		channelName: "transcripts",
	},
	discordUrl: "https://discord.com/channels/900000000000000001/400000000000000002/500000000000000099",
	canDelete: true,
	transcript: {
		version: 1,
		guildId: "900000000000000001",
		guildName: "Pixel Harbour",
		ticketId: "d4e5f6",
		channelName: "ticket-kate",
		ownerId: "100000000000000002",
		openedAt: "2026-10-25T10:02:00.000Z",
		closedAt: "2026-10-25T11:30:00.000Z",
		closedById: "100000000000000001",
		claimedById: "100000000000000001",
		earlierLeftOut: false,
		people: {
			"100000000000000002": { name: "kate", avatar: null, bot: false },
			"100000000000000001": { name: "someone", avatar: null, bot: false },
			"200000000000000001": { name: "Testify", avatar: null, bot: true },
		},
		roles: { "300000000000000003": { name: "Support", color: 3_447_003 } },
		channels: { "400000000000000001": "rules" },
		messages: [
			{
				id: "500000000000000001",
				authorId: "200000000000000001",
				createdAt: "2026-10-25T10:02:00.000Z",
				editedAt: null,
				content: "<@100000000000000002> <@&300000000000000003>",
				attachments: [],
				embeds: [
					{
						color: 9_055_851,
						author: null,
						title: "Thanks for opening a ticket",
						url: null,
						description: "Somebody from the **Support** team will be with you soon.",
						fields: [],
						footer: null,
						image: null,
					},
				],
				stickers: [],
				replyTo: null,
			},
			{
				id: "500000000000000002",
				authorId: "100000000000000002",
				createdAt: "2026-10-25T10:03:00.000Z",
				editedAt: null,
				content: "My **level** reset after the update — I was level 12. Screenshot attached.",
				attachments: [
					{
						name: "rank.png",
						url: "https://cdn.discordapp.com/attachments/400000000000000020/500000000000000002/rank.png",
						size: 48_213,
						contentType: "image/png",
					},
				],
				embeds: [],
				stickers: [],
				replyTo: null,
			},
			{
				id: "500000000000000003",
				authorId: "100000000000000002",
				createdAt: "2026-10-25T10:04:00.000Z",
				editedAt: "2026-10-25T10:05:00.000Z",
				content: "I read <#400000000000000001> first <script>alert(1)</script> [here](javascript:alert(1))",
				attachments: [{ name: "steps.txt", url: "javascript:alert(2)", size: 120, contentType: "text/plain" }],
				embeds: [],
				stickers: [],
				replyTo: null,
			},
			{
				id: "500000000000000004",
				authorId: "100000000000000001",
				createdAt: "2026-10-25T10:40:00.000Z",
				editedAt: null,
				content: "Found it — run `/rank` again and it should show *12*.\n> restored from the backup",
				attachments: [],
				embeds: [],
				stickers: [],
				replyTo: "500000000000000002",
			},
			{
				id: "500000000000000005",
				authorId: "100000000000000002",
				createdAt: "2026-10-25T11:28:00.000Z",
				editedAt: null,
				content: "It shows 12 now, thank you! ||you are the best||",
				attachments: [],
				embeds: [],
				stickers: [],
				replyTo: null,
			},
		],
	},
};

export const transcriptList: TranscriptList = { transcripts: [transcriptView.summary], hidden: 1 };

export const botStatsSettings: BotStatsSettings = { channelId: null };

export const memberCounts: MemberCounts = { total: 120, people: 108, bots: 12, joinedDay: 3, joinedWeek: 11 };

export const stickyList: StickyList = {
	limit: 25,
	entries: [
		{ channelId: "400000000000000001", message: "Read the rules", cap: 5, count: 3, posted: true, canSend: true },
	],
};

export const tempVoiceSettings: TempVoiceSettings = {
	enabled: true,
	lobbyChannelId: "400000000000000003",
	categoryId: null,
	nameTemplate: "{user}'s channel",
	userLimit: 0,
	canManage: true,
	active: 2,
};

export const autoResponderList: AutoResponderList = {
	limit: 25,
	responders: [
		{ id: "a00000000000000000000001", trigger: "rules", match: "word", reply: "Read the rules in #rules." },
		{ id: "a00000000000000000000002", trigger: "how do i get roles", match: "starts", reply: "Pick them in #roles." },
	],
};

export const scheduledMessageList: ScheduledMessageList = {
	limit: 10,
	messages: [
		{
			id: "b00000000000000000000001",
			channelId: "400000000000000001",
			message: "Game night starts in an hour.",
			repeat: "weekly",
			nextAt: "2099-10-30T18:00:00.000Z",
			canSend: true,
		},
	],
};
