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
	type TranscriptMessage,
	type TranscriptView,
	imageKey,
} from "@testify/shared";

function message(
	id: string,
	authorId: string,
	createdAt: string,
	fields: Partial<TranscriptMessage>,
): TranscriptMessage {
	return {
		id,
		authorId,
		createdAt,
		editedAt: null,
		kind: "default",
		content: "",
		command: null,
		attachments: [],
		embeds: [],
		components: [],
		reactions: [],
		stickers: [],
		replyTo: null,
		reply: null,
		mentionsEveryone: false,
		...fields,
	};
}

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

const KATE_AVATAR = "https://cdn.discordapp.com/avatars/100000000000000002/a11ce.webp?size=64";
const RANK_SCREENSHOT =
	"https://cdn.discordapp.com/attachments/400000000000000020/500000000000000002/rank.png?ex=6720&is=671f&hm=abc";

/** A closed ticket's transcript, with the markdown, mentions, replies, commands, notices, files, cards and buttons a real one carries. */
export const transcriptView: TranscriptView = {
	summary: {
		id: "65f0a1b2c3d4e5f601234567",
		ticketId: "d4e5f6",
		ownerId: "100000000000000002",
		ownerName: "kate",
		claimedByName: "someone",
		closedByName: "someone",
		closedAt: "2026-10-25T11:30:00.000Z",
		messageCount: 8,
		channelId: "400000000000000002",
		channelName: "transcripts",
	},
	discordUrl: "https://discord.com/channels/900000000000000001/400000000000000002/500000000000000099",
	canDelete: true,
	images: {
		[imageKey(KATE_AVATAR)]:
			"data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAYAAACqaXHeAAAABHNCSVQICAgIfAhkiAAAAAFzUkdCAK7OHOkAAACZSURBVHic7dBBEcAgAMAw4IFltKJmyMhjjYJe5z37Gz+2dIDWAB2gNUAHaA3QAVoDdIDWAB2gNUAHaA3QAVoDdIDWAB2gNUAHaA3QAVoDdIDWAB2gNUAHaA3QAVoDdIDWAB2gNUAHaA3QAVoDdIDWAB2gNUAHaA3QAVoDdIDWAB2gNUAHaA3QAVoDdIDWAB2gNUAHaA3QAdoDKWUC1bCjXg8AAAAASUVORK5CYII=",
		[imageKey(RANK_SCREENSHOT)]:
			"data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAdQAAACNCAYAAAAO0YvnAAAABHNCSVQICAgIfAhkiAAAAAFzUkdCAK7OHOkAAA0iSURBVHic7dxrdFTloYfx/8yQhMnkfjckIYSQoMgl4XJAkGAwOQSbIBGV2qKCrYqeYhd4KayeFuuy6iqCdbW1Xri0olWpCBYRCQVKCQQQG4xEENAgVwkEIQlkkszkfEjcZkxoj+ElafX5fdoze8/e754PebJvYwt9cEaTAADARbF39QAAAPgmIKgAABhAUAEAMICgAgBgAEEFAMAAggoAgAEEFQAAAwgqAAAGEFQAAAwgqAAAGEBQAQAwgKACAGAAQQUAwACCCgCAAQQVAAADCCoAAAYQVAAADCCoAAAYQFABADCAoAIAYABBBQDAAIIKAIABBBUAAAMIKgAABhBUAAAMIKgAABhAUAEAMICgAgBgAEEFAMAAggoAgAEEFQAAAwgqAAAGEFQAAAwgqAAAGEBQAQAwgKACAGAAQQUAwACCCgCAAQQVAAADCCoAAAYQVAAADCCoAAAYQFABADCAoAIAYABBBQDAAIIKAIABBBUAAAMIKgAABhBUAAAMIKgAABhAUAEAMICgAgBgAEEFAMAAggoAgAEEFQAAAwgqAAAGEFQAAAwgqAAAGEBQAQAwgKACAGAAQQUAwACCCgCAAd26egCd6dRjC+SwN/8PUbjwGa3/aI/xbczOydND146TJFXWVKvPIz81vg1Tlk27SznpV0iSth/8RLm/e6qrhwQA/7GMBPWtu2doZK/eF5zv8Xp1rqFBx858ro379+rBla+b2Cy60K9vmKxJgwbL5e8vSVpRVqrbly7u6mEBQJfplCNUh92u4IAABcfEKi0mVkMSk5X9myc7Y9Mw7ObMoXogO1ep0TFdPRQA+LdiPKiVNdUqO3rEem2z2RQUEKDUqBiFBwZKkjITk/SrCZP0wMo/m948LqF7Ro3R3PEF8nc41Oj1qsbtVpjT2dXDAoB/C8aDeqKmWoULn2nzfnJEpNZM/7HiQkIkSUOSevrMz0hI0qzsHA1JTFao0yl/h0PVbrc+OnFc89av1do95dayq+76kUalpEqSXn1vh94u/0Azs3OVGh2tAEc3VZ2r1eryD3Tf66/8v8b8s3Hf0X1ZY+Ww21VbX6/7VyzTn3ZuV5QrSAN6JEiSvE1N2rhv70V9N5L00LXjNHFAhhLDI+T089P5hgZVVJ3UopJiLdy6WZL0v/99nWZl50qSzjc0qP9jc3WytsZnPdtnzVFaTKwk6Z09u3Xz4ueklu/1oWvHaWCPRIU7A2Wz2VR1rlYlFR9r5vLX2qzn64gJDpG/w6H9lSc0f0OR7hw5WoN6JF7EtwEA3xyddpdvRdUpVVSdtF77d/uy5f3i4vXHKdP0nX4DFBcSIqefnxx2u8KcTg3r2UvPTZ6i0b37WMvXNzZa01FBQXrqhps1IL6HAv385bDbFR0UrNuGjdCT19/4L8d127ARmj5qjBx2uxo8Hs1bv1Z/2rldklTQf6CW3zFdy++YrmVT77ro7+CF796qn1w7Tn1j46xrjy5/f/WLi9dj+YWaeU2OJGnBxnU6W1cnSXL6+enuUVk+68lISFKvyCjr9fJd/5AkjemTrpdv+6Fy0q9QTFCw/BwOOWw2xQQFq+DKgVp5570XNf6TNdVauHWzhsx7VC+3fEcAgGadFtT0mFj1joq2Xh8/e8aanpM7Xolh4ZKkQ5+f1i1/eEG3vrhIx1qWCXMG6kdZ2dbyniavNT0qpY9q3G49una1Hl6zSsfPnrXmje/X/5+OaVRKqn42Ll9OPz95m5q0qKRYCzYUGdpjX9OGj9TEARmy2Wxq9Hr1bPEmpT3yU83fUCR3Y6P8HQ7de/U1inIFqcbt1u7jR63PXvWVG76mDB0uP4dDkvTp6Sq9+t4OSdLD4wsUExQsSdpXeUKFC5/R+N8/rbJjzafg+8XF6+lJkzu8D7/5+wbNWrGsw58HgG8y46d8Y4KCtfyO6T7vBQUEKC0mVmHO5muo7sZGLdxa/OUgHHYrIEV7yrW6vEySdF2//ro5c6gkqVdElNpjt9n04+Wvat3eDyVJfna75uSOlyTFBocoOSJSFVWn2nyum92ueZMmK9LlkiStLCvVQ29euruPJw0abD2yU3r4kLWtX6xZpcGJPZWVmqZIl0v/Mzpbc99+U0V7yjUiOUWS1Dc2zmddQ3smW9M7Pq2QWo5Or4yLl1pOTz/6zlvWY0Gz31yuN35wj/wcDl3Tp+8l20cA+DYzHtTooGBlp134j3a1262n//ZXK5qSrOt/X9X6el/rU8StVVSdsmIqSUvfLdHsnDzZbDbZbTalRse0G9Q5ueOVEtl8xPyPw59q6ktL2iyzqKRYi0qK27zfEcmt/iHYf/KEz7wPjh1RVmqaJCkjofma5PwNRZqRla0wZ6AiAl2aOnykFpcUKzkiUqlRzXfYerxevfTuNklSTvrlVrDP1tVpRVmptf7NH+9XZU2N4kND1SM0TOkxsdp74jMj+wUAaNapP+zw/tEjuvXFhW0C1y8uXj/Py9eghOYbab44ndmazWZrd51nzp/3eX30zBnVezwKaAmwv6P9XWx9M01SeOQFj2RNCWy5ZipJkzOHanLLkfdXxQQHW9O7jhy2QpubfoUWlxRr6vCRcvr5SZIOnKy0jkIjXUHW58KcTn3+xK/bXb/dZlNWajpBBQDDjAd19/GjGrngCev17276nm4ZPExquY6amdizTbj+OGWadX3V3dioiqpTavB45PIPUHxo6D/dnrfV9dSvw9vUpM/Pn1NEoEuRLpceyy/Ud//wfIfW9XWda6hXo6f9cdd7PNb06vIyK6j9Lms+ndv6euqWTw60uw6P16va+voLbv+LIAMAzLnkR6j3vPaSRvfuo4SwcAV066YHxuZq+a73rPkzr8mxYurxenX/imV6cUeJJOlXEybph1ddfUnGtWBDkQ6dPq0nJ94oh92usemXq3Bgps/YTKqt//KZzRXvl+qe1176l595tniT7s/OVXRQsBLCwjUiOUXpMc3XU92NjXp+y9+tZStrqq3panedkufOviT7AQBoX6fc5fvC1s1qamqSJF0ee5l+mT/RmtczItKaPlN33oqpJA1K+PK0rP0Cp3w7qviTA1qyfYu2HfxEkuTvcGhWdo7PMlGuIGWn9VV2Wl+N6ZN+Uds72OqoPC061mfe9QMyNDsnT9OGj9R/9ezlM6/0yCGpZf9nZucopHt3SdKHnx3zuRP4rx/tkcfbfNQb0t2pwoGZPuv5SU6e7ssaq0mDBl/UfgAA2tcp11Cf2rhOE/oPVEZCkiTplsHD9OrOHdp19LD1aIwkhXZ36r6ssVpZVqqf5+UrIyFJjV6vutntCg8M1IjkFG2t+Njo2B4veluvTL1TgX7Nz4POzcvX3Lf/IrU8hzp/4k2SpAaPR9FzZnZ4O6/vek/Dk1Nkt9mUkZCoxd+7XSvLdikpPFzTR43RZSHNp7afXL/WirwkrXy/1PoB+9G906z3v/ojExv37VX5Z8fU/7IesttsmpuXr6TwcO2vrNRNmUNUcOVASdLB01X6c+nODu1D4cBMDWt1h/EXd21LUo/QMD1eUChJqmtosL5DAPi26LSbkp5Yt0ZLvj9V3bv5KcwZqF9cN0ETnv+tXtm5XdOGj1RMULAcdrseHl+guXn5stlsKtpbrt5R0UqJjFagn79W3z1DyzoYgwvZdGCf1n64W9cPyJAkTRk6Qku2bTF+g9LCrZt1de8+ur7/IDnsdk0ckKGJLdv8wt/2f6RH3nnL572l727TnNzrFB8aat1oVe12a976tW228ciaVXrmpu8r0uVSUniE5uYV+Mw/U3deT21c1+F9yO17xQVvphqalKyhSc2xPVtXR1ABfOt02g87rPlwt8/PB45KSdWdV41WRdUpzfnLG/rg2FHVuN1q9Hp1oqZaL+/crhsXPasl27boZG2NvE1Nqna7fY5oTZmz6g3rEZ1Il0uPF9xgfBuSdPvSxZq/oUj7Kk/oXEO9vE1NqnG79fGpSj23ZZMmPP/bdj+389BBn9dlRw+rxu1us9zaPeW6bekibdy3Vydra9To9arB41HVuVptOrBP9772shYbegwIAODLFvrgjKauHgQAAP/pOu0IFQCAbzKCCgCAAQQVAAADCCoAAAYQVAAADCCoAAAYQFABADCAoAIAYABBBQDAAIIKAIABBBUAAAMIKgAABhBUAAAMIKgAABhAUAEAMICgAgBgAEEFAMAAggoAgAEEFQAAAwgqAAAGEFQAAAwgqAAAGEBQAQAwgKACAGAAQQUAwACCCgCAAQQVAAADCCoAAAYQVAAADCCoAAAYQFABADCAoAIAYABBBQDAAIIKAIABBBUAAAMIKgAABhBUAAAMIKgAABhAUAEAMICgAgBgAEEFAMAAggoAgAEEFQAAAwgqAAAGEFQAAAwgqAAAGEBQAQAwgKACAGAAQQUAwACCCgCAAQQVAAADCCoAAAYQVAAADCCoAAAYQFABADCAoAIAYABBBQDAAIIKAIABBBUAAAMIKgAABhBUAAAM+D/mg1cUA/YHkAAAAABJRU5ErkJggg==",
	},
	transcript: {
		version: 1,
		guildId: "900000000000000001",
		guildName: "Pixel Harbour",
		guildIcon: null,
		ticketId: "d4e5f6",
		channelName: "ticket-kate",
		ownerId: "100000000000000002",
		openedAt: "2026-10-25T10:02:00.000Z",
		closedAt: "2026-10-25T11:30:00.000Z",
		closedById: "100000000000000001",
		claimedById: "100000000000000001",
		earlierLeftOut: false,
		people: {
			"100000000000000002": { name: "kate", username: "kate", avatar: KATE_AVATAR, bot: false, color: 0xe91e63 },
			"100000000000000001": { name: "someone", username: "someone", avatar: null, bot: false, color: 0x3498db },
			"200000000000000001": { name: "Testify", username: "Testify", avatar: null, bot: true, color: 0 },
		},
		roles: { "300000000000000003": { name: "Support", color: 3_447_003 } },
		channels: { "400000000000000001": "rules" },
		messages: [
			message("500000000000000001", "200000000000000001", "2026-10-25T10:02:00.000Z", {
				content: "<@100000000000000002> <@&300000000000000003>",
				embeds: [
					{
						color: 9_055_851,
						author: null,
						title: "Thanks for opening a ticket",
						url: null,
						description: "Somebody from the **Support** team will be with you soon.",
						fields: [],
						image: null,
						thumbnail: null,
						footer: null,
						timestamp: null,
					},
				],
				components: [
					{
						type: "row",
						items: [
							{
								type: "button",
								label: "Close",
								style: "danger",
								emoji: { id: null, name: "🔒", animated: false },
								url: null,
								disabled: false,
							},
							{ type: "button", label: "Claim", style: "success", emoji: null, url: null, disabled: false },
						],
					},
				],
			}),
			message("500000000000000002", "100000000000000002", "2026-10-25T10:03:00.000Z", {
				content: "My **level** reset after the update — I was level 12. Screenshot attached.",
				attachments: [
					{
						name: "rank.png",
						url: RANK_SCREENSHOT,
						size: 48_213,
						contentType: "image/png",
						width: 468,
						height: 141,
						description: "My rank card showing level 1",
						spoiler: false,
					},
				],
			}),
			message("500000000000000003", "100000000000000002", "2026-10-25T10:04:00.000Z", {
				editedAt: "2026-10-25T10:05:00.000Z",
				content: "I read <#400000000000000001> first <script>alert(1)</script> [here](javascript:alert(1))",
				attachments: [
					{
						name: "steps.txt",
						url: "javascript:alert(2)",
						size: 120,
						contentType: "text/plain",
						width: null,
						height: null,
						description: null,
						spoiler: false,
					},
				],
			}),
			message("500000000000000004", "100000000000000001", "2026-10-25T10:40:00.000Z", {
				content: "Found it — run `/rank` again and it should show *12*.\n> restored from the backup",
				replyTo: "500000000000000002",
				reply: { authorId: "100000000000000002", content: "My **level** reset after the update — I was level 12." },
			}),
			message("500000000000000005", "200000000000000001", "2026-10-25T10:41:00.000Z", {
				command: { name: "rank", userId: "100000000000000002" },
				embeds: [
					{
						color: 3_447_003,
						author: { name: "kate", url: null, icon: null },
						title: "Level 12",
						url: null,
						description: null,
						fields: [
							{ name: "XP", value: "1,234", inline: true },
							{ name: "Rank", value: "#4", inline: true },
						],
						image: null,
						thumbnail: null,
						footer: { text: "Levels", icon: null },
						timestamp: "2026-10-25T10:41:00.000Z",
					},
				],
			}),
			message("500000000000000006", "100000000000000001", "2026-10-25T10:42:00.000Z", {
				kind: "pin",
				replyTo: "500000000000000002",
			}),
			message("500000000000000007", "100000000000000002", "2026-10-25T11:28:00.000Z", {
				content: "It shows 12 now, thank you! ||you are the best||",
				reactions: [{ emoji: { id: null, name: "👍", animated: false }, count: 2 }],
			}),
			message("500000000000000008", "200000000000000001", "2026-10-25T11:29:00.000Z", {
				components: [
					{
						type: "container",
						accent: 0x2ecc71,
						spoiler: false,
						children: [
							{ type: "text", content: "## Resolved\n<@100000000000000002>, your level is back." },
							{ type: "separator", divider: true, large: false },
							{
								type: "row",
								items: [
									{
										type: "button",
										label: "Docs",
										style: "link",
										emoji: null,
										url: "https://testify.example/docs",
										disabled: false,
									},
								],
							},
						],
					},
				],
			}),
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
