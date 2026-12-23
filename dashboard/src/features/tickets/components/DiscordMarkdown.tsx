import { isOnlyEmoji, type MarkdownNode, parseDiscordMarkdown, safeHref, type TicketTranscript } from "@testify/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Emoji, takeFocus } from "@/features/tickets/components/TranscriptPictures";
import { dateAndTime } from "@/lib/datetime";

/** Discord's markdown as React children, so nothing anybody wrote reaches the page as markup and a link is only ever http or https. */

type Names = Pick<TicketTranscript, "people" | "roles" | "channels">;

/** `jumbo` draws a message of nothing but emoji large, as Discord does. */
export function DiscordMarkdown({
	text,
	names,
	jumbo = false,
}: {
	text: string;
	names: Names;
	jumbo?: boolean;
}): React.JSX.Element {
	const nodes = parseDiscordMarkdown(text);
	return <>{renderNodes(nodes, names, jumbo && isOnlyEmoji(nodes))}</>;
}

function renderNodes(nodes: MarkdownNode[], names: Names, big = false): React.ReactNode[] {
	return nodes.map((node, index) => <Node key={index} node={node} names={names} big={big} />);
}

const MENTION = "bg-accent-wash text-accent rounded-chip px-0.5 font-medium";

function Node({ node, names, big }: { node: MarkdownNode; names: Names; big: boolean }): React.JSX.Element {
	const { t } = useTranslation();

	switch (node.type) {
		case "text":
			return <>{node.text}</>;
		case "break":
			return <br />;
		case "strong":
			return <strong className="font-semibold">{renderNodes(node.children, names)}</strong>;
		case "em":
			return <em>{renderNodes(node.children, names)}</em>;
		case "underline":
			return <u>{renderNodes(node.children, names)}</u>;
		case "strike":
			return <s>{renderNodes(node.children, names)}</s>;
		case "spoiler":
			return <Spoiler>{renderNodes(node.children, names)}</Spoiler>;
		case "code":
			return <code className="bg-muted rounded-chip px-1 py-0.5 font-mono text-[0.85em]">{node.text}</code>;
		case "codeBlock":
			return (
				<pre className="bg-muted rounded-field my-1 p-3 font-mono text-[0.85em] wrap-anywhere whitespace-pre-wrap">
					<code>{node.text}</code>
				</pre>
			);
		case "quote":
			return (
				<blockquote className="border-border my-1 border-l-4 pl-3">{renderNodes(node.children, names)}</blockquote>
			);
		case "heading":
			return (
				<span
					className={
						node.level === 1
							? "mt-1 block text-xl font-bold"
							: node.level === 2
								? "mt-1 block text-lg font-bold"
								: "mt-1 block font-bold"
					}
				>
					{renderNodes(node.children, names)}
				</span>
			);
		case "subtext":
			return <small className="text-muted-foreground block text-xs">{renderNodes(node.children, names)}</small>;
		case "link": {
			const href = safeHref(node.href);
			if (href === null) return <>{renderNodes(node.children, names)}</>;
			return (
				<a
					href={href}
					target="_blank"
					rel="noopener noreferrer nofollow"
					className="text-accent underline-offset-2 hover:underline"
				>
					{renderNodes(node.children, names)}
				</a>
			);
		}
		case "user":
			return <span className={MENTION}>@{names.people[node.id]?.name ?? t("tickets.unknownUser")}</span>;
		case "role":
			return <span className={MENTION}>@{names.roles[node.id]?.name ?? t("tickets.unknownRole")}</span>;
		case "channel":
			return <span className={MENTION}>#{names.channels[node.id] ?? t("tickets.unknownChannel")}</span>;
		case "everyone":
			return <span className={MENTION}>@{node.name}</span>;
		case "emoji":
			return <Emoji emoji={{ id: node.id, name: node.name, animated: node.animated }} size={big ? 48 : 22} />;
		case "timestamp": {
			const at = new Date(node.at * 1000);
			return Number.isNaN(at.getTime()) ? (
				<></>
			) : (
				<time dateTime={at.toISOString()}>{dateAndTime(at.toISOString())}</time>
			);
		}
	}
}

/** Hidden until pressed, as Discord hides it, and a button so a keyboard can reveal it too. */
function Spoiler({ children }: { children: React.ReactNode }): React.JSX.Element {
	const { t } = useTranslation();
	const [shown, setShown] = useState(false);

	if (shown) {
		return (
			<span ref={takeFocus} tabIndex={-1} className="bg-muted rounded-chip px-0.5">
				{children}
			</span>
		);
	}
	return (
		<button
			type="button"
			aria-label={t("tickets.spoiler")}
			className="bg-muted-foreground text-transparent rounded-chip cursor-pointer px-0.5 select-none"
			onClick={() => {
				setShown(true);
			}}
		>
			{children}
		</button>
	);
}
