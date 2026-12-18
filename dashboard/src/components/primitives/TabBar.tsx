import { ChevronLeft, ChevronRight, type LucideIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/primitives/Button";
import { prefersReducedMotion } from "@/hooks/usePrefersReducedMotion";
import { type TranslationKey } from "@/i18n";
import { cn } from "@/lib/cn";

/** How far one press of a scroll button moves the strip, as a share of its width: the next tabs, with one still in sight. */
const SCROLL_SHARE = 0.75;

/** A wheel that counts in lines, as Firefox's does, moves this many pixels a line. */
const LINE_HEIGHT_PX = 16;

interface StripEdges {
	start: boolean;
	end: boolean;
}

export function edgesOf(node: { scrollLeft: number; clientWidth: number; scrollWidth: number }): StripEdges {
	return {
		start: node.scrollLeft > 1,
		end: Math.ceil(node.scrollLeft + node.clientWidth) < node.scrollWidth - 1,
	};
}

export interface TabDefinition<Key extends string = string> {
	key: Key;
	label: TranslationKey;
	icon: LucideIcon;
}

function tabIds(label: string, key: string): { tabId: string; panelId: string } {
	const group = label.toLowerCase().replace(/[^a-z0-9]+/g, "-");
	return { tabId: `${group}-tab-${key}`, panelId: `${group}-panel-${key}` };
}

/** The rule is on a wrapper rather than the scroller: `overflow-x` also computes `overflow-y` to `auto`, which clips a marker hung past the edge. */
export function TabBar<Key extends string>({
	label,
	tabs,
	active,
	onSelect,
}: {
	label: string;
	tabs: readonly TabDefinition<Key>[];
	active: Key;
	onSelect: (tab: Key) => void;
}): React.JSX.Element {
	const { t } = useTranslation();
	const strip = useRef<HTMLDivElement>(null);
	const [edges, setEdges] = useState<StripEdges>({ start: false, end: false });

	useEffect(() => {
		const node = strip.current;
		if (node === null) return;

		const measure = (): void => {
			setEdges(edgesOf(node));
		};

		// A mouse wheel only turns up and down, which leaves a strip with a hidden scrollbar out of reach; it moves the strip
		// instead, and lets the page scroll once the strip is at its end.
		const wheel = (event: WheelEvent): void => {
			if (Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return;
			const before = node.scrollLeft;
			node.scrollLeft += event.deltaMode === WheelEvent.DOM_DELTA_LINE ? event.deltaY * LINE_HEIGHT_PX : event.deltaY;
			if (node.scrollLeft !== before) event.preventDefault();
		};

		measure();
		node.addEventListener("scroll", measure, { passive: true });
		node.addEventListener("wheel", wheel, { passive: false });
		const observer = new ResizeObserver(measure);
		observer.observe(node);

		return () => {
			node.removeEventListener("scroll", measure);
			node.removeEventListener("wheel", wheel);
			observer.disconnect();
		};
	}, [tabs.length]);

	// Scroll the current tab into view; `nearest` cannot move the page itself.
	useEffect(() => {
		document.getElementById(tabIds(label, active).tabId)?.scrollIntoView({ block: "nearest", inline: "nearest" });
	}, [label, active]);

	function scrollStrip(direction: -1 | 1): void {
		const node = strip.current;
		if (node === null) return;
		node.scrollBy({
			left: direction * node.clientWidth * SCROLL_SHARE,
			behavior: prefersReducedMotion() ? "auto" : "smooth",
		});
	}

	function onKeyDown(event: React.KeyboardEvent): void {
		const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
		const jump = { Home: 0, End: tabs.length - 1 }[event.key];
		if (step === undefined && jump === undefined) return;

		const at = tabs.findIndex((tab) => tab.key === active);
		const next = jump ?? (at + (step ?? 0) + tabs.length) % tabs.length;
		const chosen = tabs[next];
		if (chosen === undefined) return;

		event.preventDefault();
		onSelect(chosen.key);
		document.getElementById(tabIds(label, chosen.key).tabId)?.focus();
	}

	return (
		<div className="border-border relative border-b">
			<div
				ref={strip}
				role="tablist"
				aria-label={label}
				onKeyDown={onKeyDown}
				className={cn(
					"scrollbar-none flex gap-1 overflow-x-auto",
					// Clear under each end's scroll button, with the tabs fading out just before it.
					edges.end && "mask-r-from-[calc(100%-4rem)] mask-r-to-[calc(100%-2rem)]",
					edges.start && "mask-l-from-[calc(100%-4rem)] mask-l-to-[calc(100%-2rem)]",
				)}
			>
				{tabs.map(({ key, label: labelKey, icon: Icon }) => {
					const { tabId, panelId } = tabIds(label, key);

					return (
						<button
							key={key}
							id={tabId}
							type="button"
							role="tab"
							aria-selected={active === key}
							aria-controls={panelId}
							tabIndex={active === key ? 0 : -1}
							onClick={() => {
								onSelect(key);
							}}
							className={cn(
								"relative flex shrink-0 items-center gap-2 px-4 py-2 text-sm font-medium first:pl-0",
								"transition-colors duration-150",
								active === key ? "text-foreground" : "text-muted-foreground hover:text-foreground",
							)}
						>
							<Icon size={15} aria-hidden="true" />
							{t(labelKey)}
							{active === key && (
								<span aria-hidden="true" className="bg-primary motion-fade absolute inset-x-0 bottom-0 h-0.5" />
							)}
						</button>
					);
				})}
			</div>
			{edges.start && (
				<ScrollButton
					side="start"
					label={t("common.scrollTabsBack")}
					onClick={() => {
						scrollStrip(-1);
					}}
				/>
			)}
			{edges.end && (
				<ScrollButton
					side="end"
					label={t("common.scrollTabsForward")}
					onClick={() => {
						scrollStrip(1);
					}}
				/>
			)}
		</div>
	);
}

/**
 * The ghost icon button the rest of the dashboard uses, sat in the strip's cleared end so it needs no background of its
 * own on any surface. Out of the tab order: the arrow keys already reach every tab and bring it into view.
 */
function ScrollButton({
	side,
	label,
	onClick,
}: {
	side: "start" | "end";
	label: string;
	onClick: () => void;
}): React.JSX.Element {
	const Icon = side === "start" ? ChevronLeft : ChevronRight;

	return (
		<Button
			variant="ghost"
			tabIndex={-1}
			aria-label={label}
			onClick={onClick}
			className={cn("absolute top-1/2 size-8 min-h-0 -translate-y-1/2 p-0", side === "start" ? "left-0" : "right-0")}
		>
			<Icon size={16} aria-hidden="true" />
		</Button>
	);
}

export function TabContent({
	label,
	active,
	className,
	children,
}: {
	label: string;
	active: string;
	className?: string;
	children: React.ReactNode;
}): React.JSX.Element {
	const { tabId, panelId } = tabIds(label, active);

	return (
		<div id={panelId} role="tabpanel" aria-labelledby={tabId} tabIndex={-1} className={className}>
			{children}
		</div>
	);
}
