import { type Guild, type Invite } from "discord.js";
import { DAY_MS } from "@config/constants";
import { theme } from "@config/theme";
import { linkButton, row } from "@lib/discord/components.util";
import { container, containerMessage, text, withoutPings } from "@lib/discord/containers.util";
import { type ContainerMessage } from "@lib/discord/discord.types";
import { escapeMarkdown } from "@lib/format/format.util";
import { when } from "@lib/moderation/auditParts.util";
import { HONEYPOT_HEADING, HONEYPOT_LIMITS } from "@testify/shared";

/** What the honeypot says: the warning in the channel, and the note to whoever it removes. */

type Quiet = ContainerMessage & { allowedMentions: { parse: [] } };

export function honeypotWarning(message: string): Quiet {
	return withoutPings(
		containerMessage(container({ accent: theme.colours.error, parts: [text(HONEYPOT_HEADING), text(message)] })),
	);
}

/** Discord draws no channel mention for somebody outside the server, so the channel is named in plain text. */
export function removalNotice(guild: Pick<Guild, "name">, channelName: string, invite: Invite | null): Quiet {
	const ends = invite?.expiresAt ?? new Date(Date.now() + HONEYPOT_LIMITS.inviteDays * DAY_MS);
	const back =
		invite === null
			? "I could not make an invite for you, so ask somebody in the server for a new one."
			: `This invite is yours. It works once and ends ${when(ends)}.\n${invite.url}`;

	return withoutPings(
		containerMessage(
			container({
				accent: theme.colours.error,
				parts: [
					text(
						[
							`## You were removed from ${escapeMarkdown(guild.name)}`,
							`Your account posted in **#${escapeMarkdown(channelName)}**, which is a trap for spam bots and hacked accounts. Anybody who posts there is removed, and their recent messages are deleted.`,
						].join("\n"),
					),
					text(`### You are welcome back\nYou are not banned. ${back}`),
					text(
						"### If you did not post there\nSomebody else is probably using your account. Change your password now, then open **User Settings → Authorised Apps** and remove anything you do not know.",
					),
					...(invite === null ? [] : [row(linkButton("Rejoin", invite.url))]),
				],
			}),
		),
	);
}
