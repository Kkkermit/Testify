import { type MessageComponentInteraction, PermissionFlagsBits, type StringSelectMenuInteraction } from "discord.js";
import { defineButton } from "@core/button";
import { type TestifyClient } from "@core/client";
import { UserFacingError } from "@core/errors";
import { durationIn, permissionList, readerLanguage, say } from "@core/language";
import { because, needsPermissions, timeLeft } from "@core/why";
import { disableAuditLog } from "@database/repositories/auditLogRepository";
import { dashboardHint } from "@lib/bot";
import { type ContainerMessage, pickedChannelId } from "@lib/discord";
import {
	applyAuditLog,
	AUDIT_LOG_NEEDS,
	AUDIT_LOG_OFF,
	AUDIT_PANEL_ID,
	auditEventPanel,
	auditGroupPanel,
	auditOffPanel,
	auditPanel,
	auditTestNote,
	checkAuditTest,
	type AuditPanelView,
	readAuditLogOverview,
	scopeLabel,
	sendAuditLogTest,
} from "@lib/moderation";
import {
	type AuditLogConfigResponse,
	type AuditLogPatch,
	EVERY_AUDIT_EVENT,
	isAuditEvent,
	isAuditGroup,
	isAuditScope,
} from "@testify/shared";

type Screen = (state: AuditLogConfigResponse, view: AuditPanelView) => ContainerMessage;

/** Every press reads what is stored by then and changes only its own part of it, so an old panel undoes nothing. */
export default defineButton({
	id: AUDIT_PANEL_ID,
	ownerOnly: true,

	async run(interaction, { client, action, args }) {
		if (!interaction.isMessageComponent() || !interaction.inCachedGuild()) return;

		const { guild } = interaction;
		const language = readerLanguage(interaction);
		if (!interaction.memberPermissions.has(PermissionFlagsBits.ManageGuild)) {
			throw new UserFacingError(
				say(language, "youNeed", { permissions: permissionList(language, ["ManageGuild"]) }),
				because("you_lack", needsPermissions(["ManageGuild"])),
			);
		}

		const state = await readAuditLogOverview(guild);
		const show = async (screen: Screen, note?: string): Promise<void> => {
			await interaction.update(screen(await readAuditLogOverview(guild), viewFor(client, interaction, note)));
		};
		const save = async (patch: AuditLogPatch): Promise<unknown> => applyAuditLog(guild, patch, language);
		if (!state.enabled && action !== "on") {
			await show(auditPanel, `⚠️ ${AUDIT_LOG_OFF}`);
			return;
		}

		const [about = ""] = args;
		const ownScreen: Screen = isAuditEvent(about)
			? (now, view) => auditEventPanel(now, about, view)
			: isAuditGroup(about)
				? (now, view) => auditGroupPanel(now, about, view)
				: auditPanel;

		switch (action) {
			case "on":
			case "main": {
				const channelId = await pickedChannelId(interaction, guild, AUDIT_LOG_NEEDS);
				if (channelId === null) return;

				await save(action === "on" ? { enabled: true, channelId } : { channelId });
				await show(
					auditPanel,
					state.enabled
						? `✅ The main channel is now <#${channelId}>.`
						: "✅ Audit logging is on, with every kind of event.",
				);
				return;
			}

			case "route": {
				const channelId = await pickedChannelId(interaction, guild, AUDIT_LOG_NEEDS);
				if (channelId === null || !isAuditScope(about)) return;

				await save({ routes: [{ scope: about, channelId }] });
				await show(ownScreen, `✅ Saved. The channel for ${scopeLabel(about)} is <#${channelId}>.`);
				return;
			}

			case "unroute":
				if (!isAuditScope(about)) return;
				await save({ routes: [{ scope: about, channelId: null }] });
				await show(ownScreen);
				return;

			case "events":
				if (!interaction.isStringSelectMenu()) return;
				await save({ events: switched(interaction) });
				await show(ownScreen, "✅ Saved.");
				return;

			case "mute":
			case "unmute":
				if (!isAuditEvent(about)) return;
				await save({ events: { [about]: action === "unmute" } });
				await show(ownScreen);
				return;

			case "event": {
				const [event = ""] = interaction.isStringSelectMenu() ? interaction.values : [];
				if (isAuditEvent(event)) await show((now, view) => auditEventPanel(now, event, view));
				return;
			}

			case "all":
				await save({ events: EVERY_AUDIT_EVENT });
				await show(auditPanel, "✅ Every kind of event is on.");
				return;

			case "test": {
				const { allowed, retryAfterMs } = checkAuditTest(guild.id, interaction.user.id);
				if (!allowed) {
					throw new UserFacingError(
						say(language, "cooldown", { time: durationIn(language, retryAfterMs) }),
						because("cooldown", timeLeft(retryAfterMs)),
					);
				}
				await interaction.deferUpdate();
				const sent = await sendAuditLogTest(client, guild, interaction.user.id, language);
				const view = viewFor(client, interaction, auditTestNote(sent));
				await interaction.editReply(auditPanel(await readAuditLogOverview(guild), view));
				return;
			}

			case "off":
			case "off-yes":
				if (action === "off" && state.routes.length > 0) {
					await show(auditOffPanel);
					return;
				}
				await disableAuditLog(guild.id);
				await show(auditPanel, "✅ Audit logging is off.");
				return;

			case "home":
			case "group":
			case "off-no":
				await show(ownScreen);
				return;

			default:
				return;
		}
	},
});

/** What was ticked or unticked against what the menu showed, so an old menu does not undo somebody else's change. */
function switched({ component, values }: StringSelectMenuInteraction): AuditLogPatch["events"] {
	return Object.fromEntries(
		component.options
			.filter((option) => isAuditEvent(option.value) && values.includes(option.value) !== (option.default ?? false))
			.map((option) => [option.value, values.includes(option.value)]),
	);
}

function viewFor(
	client: TestifyClient,
	interaction: MessageComponentInteraction<"cached">,
	note: string | undefined,
): AuditPanelView {
	return {
		ownerId: interaction.user.id,
		language: readerLanguage(interaction),
		hint: dashboardHint(client.env, `/guilds/${interaction.guildId}/audit-log`),
		...(note === undefined ? {} : { note }),
	};
}
