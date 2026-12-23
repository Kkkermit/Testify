import { type DashboardUser, type ManageableGuild, partnerHref } from "@testify/shared";
import { FileText, Handshake, LogOut, Palette, Search, Settings2, ShieldQuestion } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Link, NavLink } from "react-router";
import { GuildSwitcher } from "@/app/layout/GuildSwitcher";
import { SidebarLink } from "@/app/layout/SidebarLink";
import { SidebarSection } from "@/app/layout/SidebarSection";
import { GROUP_HEADING, ICON_SLOT, RAIL_LABEL, ROW } from "@/app/layout/sidebarStyles";
import { BotMark } from "@/components/brand/BotMark";
import { FlagIcon } from "@/components/brand/FlagIcon";
import { Warning } from "@/components/form";
import { Avatar, Tooltip } from "@/components/primitives";
import { navigationFor, type NavAudience } from "@/config/navigation";
import { useSignOut } from "@/features/auth/useSignOut";
import { shortcutLabel } from "@/features/search/quickSearch.utils";
import { PartnerLink } from "@/features/site/components/PartnerLink";
import { useFeaturesOff } from "@/features/site/useFeaturesOff";
import { useSite } from "@/features/site/useSite";
import { isLocale, type Locale, LOCALE_NAMES } from "@/i18n";
import { type BotLook, BUILT_IN_BOT_NAME } from "@/lib/brand";
import { cn } from "@/lib/cn";

const FOOTER_LINKS = [
	{ to: "/appearance", labelKey: "nav.appearance", hintKey: "nav.appearanceHint" },
	{ to: "/terms", labelKey: "nav.terms", hintKey: "nav.termsHint" },
	{ to: "/privacy", labelKey: "nav.privacy", hintKey: "nav.privacyHint" },
] as const;

const FOOTER_ICON = {
	"/appearance": Palette,
	"/terms": FileText,
	"/privacy": ShieldQuestion,
} as const;

export function Sidebar({
	user,
	bot,
	guild,
	guilds = [],
	isOwner,
	mayGrant = false,
	expanded = false,
	onNavigate,
	onSearch,
}: NavAudience & {
	user: DashboardUser | null;
	guilds?: readonly ManageableGuild[];
	bot?: BotLook | undefined;
	expanded?: boolean;
	onNavigate?: () => void;
	onSearch?: () => void;
}): React.JSX.Element {
	const { t, i18n } = useTranslation();
	const active: Locale = isLocale(i18n.resolvedLanguage) ? i18n.resolvedLanguage : "en";
	const featuresOff = useFeaturesOff();
	const signOut = useSignOut();
	const label = (extra = ""): string => cn(expanded ? "" : RAIL_LABEL, extra);

	return (
		<nav
			aria-label={t("nav.sections")}
			onClick={(event) => {
				if (event.target instanceof Element && event.target.closest("a") !== null) onNavigate?.();
			}}
			className={sidebarClass(expanded)}
			data-testid={expanded ? "sidebar-drawer" : "sidebar"}
		>
			<Link to="/guilds" className={cn(ROW, "mb-4")}>
				{/* Boxed to 18px like every other row icon, so the wordmark starts on the label column too. */}
				<span aria-hidden="true" className={ICON_SLOT}>
					<BotMark src={bot?.avatarUrl} name={bot?.name ?? null} size={22} />
				</span>
				<span className={label("font-display truncate text-[0.9375rem] font-semibold")}>
					{bot?.name ?? BUILT_IN_BOT_NAME}
				</span>
			</Link>

			{onSearch !== undefined && <SearchRow onSearch={onSearch} expanded={expanded} label={label} />}

			{navigationFor({ guild, isOwner, mayGrant, featuresOff }).map((group, index) => {
				const heading = group.headingKey === undefined ? group.heading : t(group.headingKey);

				return (
					<div key={heading ?? "global"} className={index > 0 ? "mt-4" : undefined}>
						{heading !== undefined && (
							<>
								{/* At the icon-only width the rule carries the grouping, where there is no room for the words. */}
								<hr className="border-border mx-2 mb-2 lg:hidden" />
								{guild !== undefined && group.guildId === guild.id ? (
									<GuildSwitcher guild={guild} guilds={guilds} expanded={expanded} />
								) : (
									<p
										aria-hidden="true"
										className={cn(GROUP_HEADING, "truncate px-2 pb-1", expanded ? "" : "hidden lg:block")}
									>
										{heading}
									</p>
								)}
							</>
						)}
						<ul className="flex flex-col gap-1" {...(heading === undefined ? {} : { "aria-label": heading })}>
							{group.items.map((item) => (
								<li key={item.to}>
									<SidebarLink item={item} expanded={expanded} />
								</li>
							))}
							{(group.sections ?? []).map((section) => (
								<SidebarSection key={section.labelKey} section={section} expanded={expanded} />
							))}
						</ul>
					</div>
				);
			})}

			{/* Pinned to the foot of the desktop rail; in the drawer it follows on, or a tall phone leaves a band of nothing above it. */}
			<div className={cn("border-border flex flex-col gap-1 border-t pt-3", expanded ? "mt-4" : "mt-auto")}>
				{user !== null && (
					<Tooltip label={t("nav.accountHint")} placement="right">
						<NavLink
							to="/account"
							className={({ isActive }) =>
								cn(ROW, "group text-sm transition-colors duration-150", isActive ? "bg-card" : "hover:bg-card/60")
							}
						>
							<span aria-hidden="true" className={ICON_SLOT}>
								<Avatar name={user.username} url={user.avatarUrl} size={26} seed={user.id} />
							</span>
							<span className={label("flex min-w-0 flex-1 flex-col leading-tight")}>
								<span className="truncate">{user.username}</span>
								<span className="text-muted-foreground truncate text-xs">{t("nav.account")}</span>
							</span>
							<Settings2
								size={16}
								aria-hidden="true"
								className={cn(
									"text-muted-foreground group-hover:text-foreground shrink-0",
									expanded ? "" : "hidden lg:block",
								)}
							/>
						</NavLink>
					</Tooltip>
				)}

				{/* Rows like every other, so the icon-only rail keeps each one with its name read aloud. */}
				{FOOTER_LINKS.map(({ to, labelKey, hintKey }) => {
					const Icon = FOOTER_ICON[to];
					return (
						<Tooltip key={to} label={t(hintKey)} placement="right">
							<Link
								to={to}
								className={cn(
									ROW,
									"text-muted-foreground hover:text-foreground hover:bg-card/60 text-sm transition-colors duration-150",
								)}
							>
								<Icon size={18} aria-hidden="true" className="shrink-0" />
								<span className={label("truncate")}>{t(labelKey)}</span>
							</Link>
						</Tooltip>
					);
				})}

				<Tooltip label={t("nav.languageHint")} placement="right">
					<Link
						to="/appearance#language"
						className={cn(
							ROW,
							"text-muted-foreground hover:text-foreground hover:bg-card/60 text-sm transition-colors duration-150",
						)}
					>
						<span aria-hidden="true" className={ICON_SLOT}>
							<FlagIcon locale={active} />
						</span>
						<span className={label("truncate")} lang={active}>
							{LOCALE_NAMES[active]}
						</span>
					</Link>
				</Tooltip>

				<Tooltip label={t("nav.signOutHint")} placement="right">
					<button
						type="button"
						disabled={signOut.busy}
						onClick={() => {
							signOut.signOut();
						}}
						className={cn(
							ROW,
							"text-muted-foreground hover:text-foreground hover:bg-card/60 text-sm transition-colors duration-150",
						)}
					>
						<LogOut size={18} aria-hidden="true" className="shrink-0" />
						<span className={label("truncate")}>{t("nav.signOut")}</span>
					</button>
				</Tooltip>
				{signOut.failed && (
					<Warning urgent>
						<span className={label()}>{t("nav.signOutFailed")}</span>
					</Warning>
				)}
				<SidebarPartner expanded={expanded} />
			</div>
		</nav>
	);
}

function SearchRow({
	onSearch,
	expanded,
	label,
}: {
	onSearch: () => void;
	expanded: boolean;
	label: (extra?: string) => string;
}): React.JSX.Element {
	const { t } = useTranslation();
	const shortcut = shortcutLabel(navigator.userAgent);

	return (
		<Tooltip label={t("search.hint", { shortcut })} placement="right">
			<button
				type="button"
				onClick={onSearch}
				aria-keyshortcuts="Control+K Meta+K"
				className={cn(
					ROW,
					"border-border text-muted-foreground hover:text-foreground hover:bg-card/60 mb-3 w-full border text-sm transition-colors duration-150",
				)}
			>
				<Search size={18} aria-hidden="true" className="shrink-0" />
				<span className={label("flex-1 truncate text-left")}>{t("search.open")}</span>
				{/* A phone has no keyboard to press it on, so the drawer leaves it out. */}
				<kbd
					aria-hidden="true"
					className={cn(
						"border-border rounded-chip border px-1.5 font-mono text-[0.6875rem]",
						expanded ? "hidden" : "hidden lg:inline",
					)}
				>
					{shortcut}
				</kbd>
			</button>
		</Tooltip>
	);
}

/** Only where this copy's config names a host. The icon-only rail has no room for the badge, so it gets a row like the others. */
function SidebarPartner({ expanded }: { expanded: boolean }): React.JSX.Element | null {
	const { t } = useTranslation();
	const partner = useSite().data?.hostingPartner ?? null;
	if (partner === null) return null;

	const label = `${t("site.partner.badge", { name: partner.name })} · ${t("site.partner.noteShort")}`;

	return (
		<>
			{!expanded && (
				<Tooltip label={label} placement="right">
					<a
						href={partnerHref("sidebar")}
						rel="sponsored noreferrer"
						className={cn(
							ROW,
							"text-muted-foreground hover:text-foreground hover:bg-card/60 text-sm transition-colors duration-150 lg:hidden",
						)}
					>
						<Handshake size={18} aria-hidden="true" className="shrink-0" />
						<span className="sr-only">{label}</span>
					</a>
				</Tooltip>
			)}
			<div className={cn("flex-col gap-1 px-2 pt-3", expanded ? "flex" : "hidden lg:flex")}>
				<PartnerLink partner={partner} placement="sidebar" />
				<p className="text-muted-foreground text-xs">{t("site.partner.noteShort")}</p>
			</div>
		</>
	);
}

/**
 * Capped to the viewport in the rail, or as a flex child it stretches to a container that grows with the page. The room at
 * the drawer's end lets its last row clear a phone's home bar.
 */
function sidebarClass(expanded: boolean): string {
	const base = "border-border flex shrink-0 flex-col p-3";
	return expanded
		? `${base} bg-sidebar h-full w-64 overflow-y-auto overscroll-contain border-r pb-20`
		: `${base} bg-sidebar scrollbar-none sticky top-0 hidden h-dvh w-16 overflow-y-auto border-r md:flex lg:w-60`;
}
