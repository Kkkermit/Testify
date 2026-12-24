import { PermissionFlagsBits } from "discord.js";

export const ANTILINK_PANEL_ID = "antilink";

export const AUDIT_PANEL_ID = "audit";

/** The buttons under an audit log post, which anybody who can see the log may press. */
export const AUDIT_POST_ID = "auditpost";

/** What the bot needs in a log channel, beyond seeing it and posting there. */
export const AUDIT_LOG_NEEDS = [PermissionFlagsBits.EmbedLinks] as const;

export const DEFAULT_REASON = "No reason provided";

export const WARN_LADDER_ID = "warnladder";

export const MODERATION_FORM_ID = "modform";

/** The right-click Warn asks what `/warn` asks, and goes off with it. */
export const WARN_MENU = { switchedBy: "warn", permissions: [PermissionFlagsBits.ModerateMembers] };

/** The right-click Time out asks what `/mute` asks, and goes off with it. */
export const TIMEOUT_MENU = {
	switchedBy: "mute",
	permissions: [PermissionFlagsBits.ModerateMembers],
	botPermissions: [PermissionFlagsBits.ModerateMembers],
};

/** Cases on an audit log post asks what `/case list` asks, and goes off with it. */
export const CASES_MENU = { switchedBy: "case", permissions: [PermissionFlagsBits.ModerateMembers] };

/** Unban on an audit log post asks what `/unban` asks, and goes off with it. */
export const UNBAN_MENU = {
	switchedBy: "unban",
	permissions: [PermissionFlagsBits.BanMembers],
	botPermissions: [PermissionFlagsBits.BanMembers],
};
