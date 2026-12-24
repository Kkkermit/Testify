import { PermissionFlagsBits } from "discord.js";

export const ANTILINK_PANEL_ID = "antilink";

export const AUDIT_PANEL_ID = "audit";

export const AUDIT_POST_ID = "auditpost";

/** Beyond seeing a log channel and posting there. */
export const AUDIT_LOG_NEEDS = [PermissionFlagsBits.EmbedLinks] as const;

export const DEFAULT_REASON = "No reason provided";

export const WARN_LADDER_ID = "warnladder";

export const MODERATION_FORM_ID = "modform";

/** Each right-click action and log post button asks what its command asks, and goes off with it. */
export const WARN_MENU = { switchedBy: "warn", permissions: [PermissionFlagsBits.ModerateMembers] };

export const TIMEOUT_MENU = {
	switchedBy: "mute",
	permissions: [PermissionFlagsBits.ModerateMembers],
	botPermissions: [PermissionFlagsBits.ModerateMembers],
};

export const CASES_MENU = { switchedBy: "case", permissions: [PermissionFlagsBits.ModerateMembers] };

export const UNBAN_MENU = {
	switchedBy: "unban",
	permissions: [PermissionFlagsBits.BanMembers],
	botPermissions: [PermissionFlagsBits.BanMembers],
};
