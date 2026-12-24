import { type Message } from "discord.js";
import { shownIn } from "@lib/discord/forwards.util";
import { cleanupWords } from "@lib/honeypot/honeypotPanel.util";
import { filesOf } from "@lib/moderation/auditMessages.util";
import { aboutPerson, line, madeAt, personText, when } from "@lib/moderation/auditParts.util";
import { type AuditEntry } from "@lib/moderation/auditPost.util";
import { type HoneypotCleanup } from "@testify/shared";

export interface Caught {
	/** For the case, which says the same in one line. */
	reason: string;
	/** Whether they got the note, and whether it had a way back in it. */
	noted: boolean;
	invited: boolean;
	/** False when Discord refused to lift the ban, which the softban job then does. */
	lifted: boolean;
	cleanupHours: HoneypotCleanup;
}

export function honeypotCaught(message: Message<true>, caught: Caught): AuditEntry {
	const { author, channelId } = message;
	const said = shownIn(message);

	return {
		event: "honeypotCatch",
		emoji: "🍯",
		title: "Caught by the honeypot",
		tone: "moderated",
		lines: [
			...line("Member", personText(author)),
			...line("Posted in", `<#${channelId}>`),
			...line("Account made", when(madeAt(author.id))),
			...line(
				"Ban",
				caught.lifted
					? "Given and lifted straight away, so they can come back"
					: "Given, but Discord would not lift it. I try again within two minutes",
			),
			...line("Deleted", `Everything they posted in this server in ${cleanupWords(caught.cleanupHours)}`),
			...line("Note to them", noteSent(caught)),
			...filesOf(said.attachments, said.stickers),
		],
		...(said.content === "" ? {} : { quotes: [{ label: "What they posted", text: said.content }] }),
		...aboutPerson(author, caught.lifted ? "gone" : "banned"),
		screen: "/honeypot",
		ids: { User: author.id },
	};
}

function noteSent({ noted, invited }: Caught): string {
	if (!noted) return "Not sent, as I cannot message them, so they have no invite back";
	return invited
		? "Sent, with an invite back that works once"
		: "Sent without an invite, as I could not make one, so it says to ask for one";
}
