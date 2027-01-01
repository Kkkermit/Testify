import { ButtonStyle, type Guild, PermissionFlagsBits } from "discord.js";
import { customId } from "@core/button";
import { UserFacingError } from "@core/errors";
import { type TicketSetupRecord } from "@database/models/tickets.schema";
import { countOpenTickets, getTicketSetup, saveTicketSetup } from "@database/repositories/ticketRepository";
import { requireSendable } from "@lib/discord/channelPick.util";
import { requirePostable } from "@lib/discord/channels.util";
import { button, row } from "@lib/discord/components.util";
import { embed } from "@lib/discord/embeds.util";
import { problemText } from "@lib/format/problemText.util";
import { pingProblem } from "@lib/roles/roleReach.util";
import { TICKET_ID } from "@lib/tickets/tickets.constants";
import { type TicketPatch, type TicketSettings, ticketBlocked } from "@testify/shared";

const DEFAULT_DESCRIPTION = "Press the button below and we will be with you shortly.";
const DEFAULT_LABEL = "Create ticket";

/** The first records have no `messageId` field at all, rather than a null one. */
type StoredTicketSetup = Omit<TicketSetupRecord, "messageId"> & { messageId?: string | null };

/** Older records store an unset destination as an empty string, which would otherwise count as chosen. */
const chosen = (id: string | undefined): string | null => (id === undefined || id === "" ? null : id);

export function normaliseTicketSetup(setup: StoredTicketSetup | null, openTickets = 0): TicketSettings {
	return {
		enabled: setup !== null && setup.enabled !== false,
		panelChannelId: chosen(setup?.channelId),
		categoryId: chosen(setup?.categoryId),
		transcriptChannelId: chosen(setup?.transcriptChannelId),
		staffRoleId: chosen(setup?.handlerRoleId),
		description: setup?.description ?? DEFAULT_DESCRIPTION,
		buttonLabel: setup?.buttonLabel ?? DEFAULT_LABEL,
		posted: (setup?.messageId ?? null) !== null,
		openTickets,
	};
}

export async function readTickets(guild: Guild): Promise<TicketSettings> {
	const [setup, open] = await Promise.all([getTicketSetup(guild.id, { evenIfOff: true }), countOpenTickets(guild.id)]);

	return normaliseTicketSetup(setup, open);
}

/** Posts the panel, or edits the one already there, and answers with the message it left behind. */
export async function publishTicketPanel(
	guild: Guild,
	settings: TicketSettings,
	existingMessageId: string | null = null,
): Promise<string> {
	if (settings.panelChannelId === null) throw new UserFacingError("Choose a channel for the ticket panel first.");

	const channel = await requireSendable(guild, settings.panelChannelId);
	requirePostable(channel, "en", [PermissionFlagsBits.EmbedLinks]);

	const payload = {
		embeds: [embed({ category: "tickets", title: "Need a hand?", description: settings.description })],
		components: [
			row(
				button({
					id: customId(TICKET_ID, "open"),
					label: settings.buttonLabel,
					emoji: "🎫",
					style: ButtonStyle.Primary,
				}),
			),
		],
	};

	if (existingMessageId !== null) {
		const already = await channel.messages.fetch(existingMessageId).catch(() => null);
		if (already !== null) {
			await already.edit(payload);
			return already.id;
		}
	}

	return (await channel.send(payload)).id;
}

/** The staff role is pinged as each ticket opens, so it is one its chooser could ping, and never @everyone. */
export function staffRoleProblem(guild: Guild, roleId: string, mentionsEveryRole: boolean): string | null {
	if (roleId === guild.id) return "Pick a staff role rather than @everyone, or every member would see every ticket.";
	const role = guild.roles.cache.get(roleId);
	return role === undefined ? "That role is not in this server." : pingProblem(role, mentionsEveryRole);
}

/** Merges onto a fresh read, so two admins editing at once cannot overwrite each other's untouched fields. */
export async function applyTickets(
	guild: Guild,
	patch: TicketPatch,
	everyoneRoleId: string,
	mentionsEveryRole: boolean,
): Promise<{ settings: TicketSettings } | { problem: string }> {
	const current = await readTickets(guild);
	if (patch.staffRoleId !== undefined && patch.staffRoleId !== current.staffRoleId) {
		const problem = staffRoleProblem(guild, patch.staffRoleId, mentionsEveryRole);
		if (problem !== null) return { problem };
	}

	const next: TicketSettings = {
		...current,
		panelChannelId: patch.panelChannelId ?? current.panelChannelId,
		categoryId: patch.categoryId ?? current.categoryId,
		transcriptChannelId: patch.transcriptChannelId ?? current.transcriptChannelId,
		staffRoleId: patch.staffRoleId ?? current.staffRoleId,
		description: patch.description ?? current.description,
		buttonLabel: patch.buttonLabel ?? current.buttonLabel,
	};

	const problem = ticketBlocked(next);
	if (problem !== null) return { problem: problemText(problem) };

	// A panel posted in the old channel is not the panel in the new one, so its id cannot carry over.
	const moved = patch.panelChannelId !== undefined && patch.panelChannelId !== current.panelChannelId;
	const stored = await getTicketSetup(guild.id, { evenIfOff: true });
	const existing = moved ? null : (stored?.messageId ?? null);
	const messageId = patch.publish === true ? await publishTicketPanel(guild, next, existing) : existing;
	// Tickets somebody turned off stay off while their wording is edited, until the panel is posted again.
	const enabled = patch.publish === true || stored === null || current.enabled;

	await saveTicketSetup(guild.id, {
		channelId: next.panelChannelId ?? "",
		categoryId: next.categoryId ?? "",
		transcriptChannelId: next.transcriptChannelId ?? "",
		handlerRoleId: next.staffRoleId ?? "",
		everyoneRoleId,
		description: next.description,
		buttonLabel: next.buttonLabel,
		buttonEmoji: "🎫",
		messageId,
		enabled,
	});

	return { settings: { ...next, enabled, posted: messageId !== null } };
}
