/** Not short at all means the money was spent between reading the balance and taking it. */
function shortBy(needed: number, purse: "wallet" | "bank"): string {
	return needed > 0
		? `You need **${needed.toLocaleString("en-US")}** more in your ${purse}.`
		: `Your ${purse} changed while I was doing that. Check \`/balance\` and try again.`;
}

export const strings = {
	generic: {
		guildOnly: "This command can only be used inside a server.",
		profanity: "That text includes profanity, which is not allowed here.",
	},

	economy: {
		noAccount: "You do not have an economy account yet. Create one with `/economy create`.",
		targetNoAccount: (tag: string): string => `${tag} does not have an economy account yet.`,
		insufficientWallet: (needed: number): string => shortBy(needed, "wallet"),
		insufficientBank: (needed: number): string => shortBy(needed, "bank"),
		amountPositive: "The amount has to be a whole number above 0, like 500 or 2,500.",
		selfTarget: "You cannot target yourself with this command.",
		botTarget: "Bots do not have economy accounts.",
	},

	ticket: {
		created: "Your ticket has been created.",
		alreadyExists: "You already have a ticket open. Close the current one before opening another.",
		alreadyClosing: "This ticket is already closing.",
		notSetUp: "Tickets are not switched on in this server. An admin can set them up with `/ticket setup`.",
		cannotCreate: "I need the Manage Channels permission to open a ticket. Ask an admin to give it to me.",
		noRoom: "This server has as many channels as Discord allows, so no ticket can open. Ask an admin to delete one.",
		staffRoleGone: "The role that handles tickets has been deleted. Ask an admin to pick another with `/ticket setup`.",
		staffOnly: "Only the staff who handle tickets can do that.",
		notYours: "Only the staff who handle tickets, and the member who opened this one, can do that.",
		notText:
			"This ticket's channel is no longer a text channel. Ask an admin to turn it back into one, or to delete it.",
		welcomeTitle: "Welcome, and thanks for opening a ticket. Please describe your problem in detail.",
		welcomeDescription:
			"A member of the moderation team will take care of your request shortly.\nThank you for waiting patiently.",
		closeLabel: "Close",
		closeEmoji: "📪",
		lockLabel: "Lock",
		lockEmoji: "🔒",
		unlockLabel: "Unlock",
		unlockEmoji: "🔓",
		claimLabel: "Claim",
		claimEmoji: "👋",
		manageLabel: "Members",
		manageEmoji: "➕",
		manageMenuTitle: "Choose a member.",
		cannotAdd: "Pick a person in this server who did not open the ticket. Bots cannot be added.",
		closingTitle: "This ticket is being closed…",
		closingDescription: "The ticket will be closed in 5 seconds.",
		locked: "Ticket was locked successfully.",
		alreadyLocked: "This ticket is already locked.",
		unlocked: "Ticket was unlocked successfully.",
		alreadyUnlocked: "This ticket is already unlocked.",
		claimed: "Ticket was successfully claimed by",
		alreadyClaimed: "Ticket is already claimed by",
		transcriptMember: "Member:",
		transcriptClaimed: "Claimed:",
		transcriptModerator: "Moderator:",
		transcriptOnline: "Read it on the dashboard",
		memberAdded: "has been added to the ticket.",
		memberRemoved: "has been removed from the ticket.",
	},

	moderation: {
		hierarchyUser: "You cannot moderate someone with a role equal to or higher than yours.",
		hierarchyBot: "I cannot moderate someone with a role equal to or higher than mine.",
		notModeratable: "I am not able to moderate that member.",
		selfTarget: "You cannot use this command on yourself.",
		botTarget: "You cannot use this command on me.",
		memberNotFound: "That member is not in this server.",
	},

	testPost: {
		note: (what: string, server: string): string =>
			`-# A test of ${what} from the dashboard of **${server}**, sent only to you. The next message is what members will see.`,
		what: {
			greeting: "the welcome message",
			goodbye: "the goodbye message",
			birthday: "the birthday post",
			announcement: "an announcement",
			plain: "a message",
		},
		dmClosed:
			"Discord would not deliver a direct message to you. Allow direct messages from members of this server in your privacy settings, then try again.",
		notAMember: "You are not in this server, so there is no member to fill the message in for.",
	},

	verification: {
		alreadyVerified: "You are already verified in this server.",
		wrongCode: "That code is not correct, or has run out. Press Verify again for a new one.",
		cannotGiveRole: "I need the Manage Roles permission to verify you. Ask an admin to give it to me.",
		success: "You have been verified.",
	},

	site: {
		/** The home page's description in a search result and a pasted link's card, kept under 160 characters. */
		preview: (bot: string): string =>
			`${bot} is a free, open-source Discord bot to add or host yourself: moderation, tickets, levels, economy, music and giveaways, with a web dashboard.`,
	},
} as const;
