import { ButtonStyle } from "discord.js";
import { customId } from "@core/button";
import { button, channelSelect, option, roleSelect, row, select } from "@lib/discord/components.util";
import {
	container,
	containerMessage,
	divider,
	sectionWithButton,
	text,
	withoutPings,
} from "@lib/discord/containers.util";
import { type ContainerMessage, type ContainerPart } from "@lib/discord/discord.types";
import { LEVEL_TABS, LEVEL_PANEL_ID } from "@lib/levelling/levelling.constants";
import { type LevelPanelState, type LevelTab } from "@lib/levelling/levelling.types";
import { LEVEL_LIMITS } from "@lib/levelling/levelling.util";

/** The levelling configuration as four tabs of controls. */

const TAB_LABELS: Record<LevelTab, string> = {
	overview: "Overview",
	boosts: "XP boosts",
	rewards: "Role rewards",
	ignores: "Ignored",
};

export function isLevelTab(value: string): value is LevelTab {
	return (LEVEL_TABS as readonly string[]).includes(value);
}

/** The tab is always the first argument, so every control knows which screen to re-render. */
function control(action: string, state: LevelPanelState, ownerId: string, ...args: (string | number)[]): string {
	return customId(LEVEL_PANEL_ID, action, state.tab, ...args, ownerId);
}

function tabRow(state: LevelPanelState, ownerId: string): ContainerPart {
	return row(
		...LEVEL_TABS.map((tab) =>
			button({
				id: customId(LEVEL_PANEL_ID, "tab", tab, ownerId),
				label: TAB_LABELS[tab],
				style: tab === state.tab ? ButtonStyle.Primary : ButtonStyle.Secondary,
				disabled: tab === state.tab,
			}),
		),
	);
}

function heading(state: LevelPanelState): string {
	const status = state.config.enabled ? "🟢 On" : "🔴 Off";
	const boosts = `${String(state.config.boosts.length)} boost ${state.config.boosts.length === 1 ? "role" : "roles"}`;
	const rewards = `${String(state.config.rewards.length)} ${state.config.rewards.length === 1 ? "reward" : "rewards"}`;
	return `## 📈 Levelling — ${TAB_LABELS[state.tab]}\n-# ${status} · ${boosts} · ${rewards}`;
}

function overview(state: LevelPanelState, ownerId: string): ContainerPart[] {
	const { config } = state;
	const where = config.levelUpChannelId === null ? "wherever they were talking" : `in <#${config.levelUpChannelId}>`;

	return [
		text(
			config.enabled
				? `Members earn XP for talking.\nLevel-ups are announced **${config.announce ? where : "nowhere — announcements are off"}**.`
				: "Levelling is off. Nobody is earning XP.\n-# Turn it on below; everything else can be set up afterwards.",
		),
		divider(),
		...(state.canSend
			? []
			: [text("⚠️ **I cannot post there**\nLet me send messages in that channel, or pick another.")]),
		text("**Announcement channel**\n-# Leave it unset to reply wherever they were talking."),
		row(
			channelSelect({
				id: control("channel", state, ownerId),
				placeholder: "Announce level-ups in…",
				disabled: !config.enabled || !config.announce,
				...(config.levelUpChannelId !== null ? { defaultChannelIds: [config.levelUpChannelId] } : {}),
			}),
		),
		row(
			button({
				id: control("toggle", state, ownerId),
				label: config.enabled ? "Turn off" : "Turn on",
				style: config.enabled ? ButtonStyle.Danger : ButtonStyle.Success,
			}),
			button({
				id: control("announce", state, ownerId),
				label: config.announce ? "Silence level-ups" : "Announce level-ups",
				disabled: !config.enabled,
			}),
			button({
				id: control("here", state, ownerId),
				label: "Announce in chat",
				disabled: !config.enabled || !config.announce || config.levelUpChannelId === null,
			}),
			button({
				id: control("reset", state, ownerId),
				label: "Reset everything",
				style: ButtonStyle.Danger,
				disabled: !config.enabled && config.boosts.length === 0 && config.rewards.length === 0,
			}),
		),
	];
}

function boosts(state: LevelPanelState, ownerId: string): ContainerPart[] {
	const { config } = state;
	const parts: ContainerPart[] = [
		text(
			config.boosts.length === 0
				? `Pick roles that should earn XP faster. Up to ${LEVEL_LIMITS.maxBoosts}.\n-# A member with several boost roles gets the best one, not all of them multiplied together.`
				: "Press a multiplier to change it. Deselect a role in the menu to stop it boosting.",
		),
	];

	if (config.boosts.length > 0) {
		parts.push(divider());
		for (const boost of config.boosts) {
			parts.push(
				sectionWithButton(
					`<@&${boost.roleId}> — **×${boost.multiplier}** XP`,
					button({
						id: control("cycle", state, ownerId, boost.roleId),
						label: `×${boost.multiplier}`,
						style: ButtonStyle.Primary,
					}),
				),
			);
		}
	}

	parts.push(
		divider(),
		text("**Boost roles**\n-# What is ticked earns extra XP. Deselect a role to stop boosting it."),
		row(
			roleSelect({
				id: control("boost-roles", state, ownerId),
				placeholder: "Which roles earn bonus XP…",
				minValues: 0,
				maxValues: LEVEL_LIMITS.maxBoosts,
				defaultRoleIds: config.boosts.map((boost) => boost.roleId),
			}),
		),
	);

	return parts;
}

function rewards(state: LevelPanelState, ownerId: string): ContainerPart[] {
	const { config } = state;
	const parts: ContainerPart[] = [
		text(
			config.rewards.length === 0
				? `Hand out a role when someone reaches a level. Up to ${LEVEL_LIMITS.maxRewards}.\n-# Pick a role below and it will ask which level.`
				: config.stackRewards
					? "Members keep every reward they have earned."
					: "Members keep only their highest reward; lower ones are taken back.",
		),
	];

	// One menu rather than a button beside each: ten rewards with a button apiece is more than one message holds.
	if (config.rewards.length > 0) {
		parts.push(
			divider(),
			text(config.rewards.map((reward) => `**Level ${reward.level}** → <@&${reward.roleId}>`).join("\n")),
			row(
				select({
					id: control("unreward", state, ownerId),
					placeholder: "Remove a reward…",
					options: config.rewards.map((reward) =>
						option({ label: `Remove the level ${reward.level} reward`, value: String(reward.level) }),
					),
				}),
			),
		);
	}

	parts.push(
		divider(),
		text("**Add a reward**\n-# Pick a role and I will ask which level earns it."),
		row(
			roleSelect({
				id: control("reward-role", state, ownerId),
				placeholder: "Give a role at a certain level…",
				disabled: config.rewards.length >= LEVEL_LIMITS.maxRewards,
			}),
		),
		row(
			button({
				id: control("stack", state, ownerId),
				label: config.stackRewards ? "Keep only the highest" : "Keep every reward",
				disabled: config.rewards.length === 0,
			}),
		),
	);

	return parts;
}

function ignores(state: LevelPanelState, ownerId: string): ContainerPart[] {
	const { config } = state;

	return [
		text(
			"Channels and roles that earn no XP at all.\n-# Useful for a spam channel, a bot-commands channel, or a muted role.",
		),
		divider(),
		text(
			config.ignoredChannelIds.length === 0
				? "**Ignored channels**\n-# None — every channel earns XP."
				: `**Ignored channels**\n${config.ignoredChannelIds.map((id) => `<#${id}>`).join(" ")}`,
		),
		row(
			channelSelect({
				id: control("ignore-channels", state, ownerId),
				placeholder: "Channels that earn no XP…",
				minValues: 0,
				maxValues: LEVEL_LIMITS.maxIgnoredChannels,
				defaultChannelIds: config.ignoredChannelIds,
			}),
		),
		divider({ spacer: true }),
		text(
			config.ignoredRoleIds.length === 0
				? "**Ignored roles**\n-# None — every member earns XP."
				: `**Ignored roles**\n${config.ignoredRoleIds.map((id) => `<@&${id}>`).join(" ")}`,
		),
		row(
			roleSelect({
				id: control("ignore-roles", state, ownerId),
				placeholder: "Roles that earn no XP…",
				minValues: 0,
				maxValues: LEVEL_LIMITS.maxIgnoredRoles,
				defaultRoleIds: config.ignoredRoleIds,
			}),
		),
	];
}

const TABS: Record<LevelTab, (state: LevelPanelState, ownerId: string) => ContainerPart[]> = {
	overview,
	boosts,
	rewards,
	ignores,
};

export function levelPanel(
	state: LevelPanelState,
	ownerId: string,
): ContainerMessage & { allowedMentions: { parse: [] } } {
	const parts: ContainerPart[] = [text(heading(state))];

	if (state.note !== undefined) parts.push(text(`-# ${state.note}`));
	parts.push(divider(), ...TABS[state.tab](state, ownerId), divider(), tabRow(state, ownerId));

	return withoutPings(containerMessage(container({ category: "levelling", parts })));
}
