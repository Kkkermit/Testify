import { ButtonStyle, type User } from "discord.js";
import { theme } from "@config/theme";
import { customId } from "@core/button";
import { type EconomyAccount } from "@database/models/economy.schema";
import { button, row } from "@lib/discord/components.util";
import { container, containerMessage, divider, sectionWithThumbnail, text } from "@lib/discord/containers.util";
import { type ContainerMessage, type ContainerPart } from "@lib/discord/discord.types";
import { BALANCE_PANEL_ID } from "@lib/economy/economy.constants";
import { dailyReady } from "@lib/economy/economyActions.util";
import { escapeMarkdown, formatNumber } from "@lib/format/format.util";

/** The wallet, and the things you would do next. */

/** `note` is a banner after an action, rather than a second message. Somebody else's balance has no buttons. */
export function balancePanel(
	account: Pick<EconomyAccount, "wallet" | "bank" | "lastDaily">,
	whose: Pick<User, "id" | "username" | "displayAvatarURL">,
	ownerId: string,
	note?: string,
): ContainerMessage {
	const total = account.wallet + account.bank;

	const body =
		`## 💰 ${escapeMarkdown(whose.username)}'s balance\n` +
		`${theme.emoji.wallet} **Wallet** ${formatNumber(account.wallet)}\n` +
		`${theme.emoji.bank} **Bank** ${formatNumber(account.bank)}\n` +
		`${theme.emoji.coin} **Total** ${formatNumber(total)}`;

	const parts: ContainerPart[] = [
		...(note === undefined ? [] : [text(`✅ ${note}`), divider()]),
		sectionWithThumbnail(body, whose.displayAvatarURL(), `${whose.username}'s avatar`),
	];

	if (whose.id !== ownerId) return containerMessage(container({ category: "economy", parts }));

	return containerMessage(
		container({
			category: "economy",
			parts: [
				...parts,
				divider(),
				row(
					button({
						id: customId(BALANCE_PANEL_ID, "dep", ownerId),
						label: "Deposit",
						emoji: theme.emoji.bank,
						disabled: account.wallet <= 0,
					}),
					button({
						id: customId(BALANCE_PANEL_ID, "wit", ownerId),
						label: "Withdraw",
						emoji: theme.emoji.wallet,
						disabled: account.bank <= 0,
					}),
					button({
						id: customId(BALANCE_PANEL_ID, "daily", ownerId),
						label: "Daily",
						style: ButtonStyle.Success,
						disabled: !dailyReady(account.lastDaily),
					}),
				),
				row(
					button({ id: customId(BALANCE_PANEL_ID, "shop", ownerId), label: "Shop", emoji: "🛒" }),
					button({ id: customId(BALANCE_PANEL_ID, "inv", ownerId), label: "Inventory", emoji: "🎒" }),
					button({ id: customId(BALANCE_PANEL_ID, "refresh", ownerId), label: "Refresh", emoji: "🔄" }),
				),
			],
		}),
	);
}
