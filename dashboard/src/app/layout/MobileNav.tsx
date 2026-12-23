import { type DashboardUser, type ManageableGuild } from "@testify/shared";
import { Menu, Search, X } from "lucide-react";
import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { Sidebar } from "@/app/layout/Sidebar";
import { BotMark } from "@/components/brand/BotMark";
import { Avatar, ScreenLayer } from "@/components/primitives";
import { type NavAudience } from "@/config/navigation";
import { type BotLook, BUILT_IN_BOT_NAME } from "@/lib/brand";
import { cn } from "@/lib/cn";

export function MobileNav({
	user,
	bot,
	guild,
	guilds,
	isOwner,
	mayGrant = false,
	open,
	onOpenChange,
	onSearch,
}: NavAudience & {
	user: DashboardUser | null;
	guilds: readonly ManageableGuild[];
	bot?: BotLook | undefined;
	open: boolean;
	onOpenChange: (open: boolean) => void;
	onSearch: () => void;
}): React.JSX.Element {
	const { t } = useTranslation();
	const openerRef = useRef<HTMLButtonElement>(null);
	const panelRef = useRef<HTMLDivElement>(null);
	const wasOpen = useRef(false);

	useEffect(() => {
		// After the render that lifts `inert` from the header, or the button cannot take focus.
		if (!open) {
			if (wasOpen.current) openerRef.current?.focus();
			wasOpen.current = false;
			return;
		}
		wasOpen.current = true;

		panelRef.current?.querySelector("a")?.focus();

		// The page behind would otherwise take the swipe meant for the drawer.
		const scrolling = document.body.style.overflow;
		document.body.style.overflow = "hidden";

		const onKeyDown = (event: KeyboardEvent): void => {
			if (event.key === "Escape") onOpenChange(false);
		};

		// A large phone turned on its side has the rail instead, and the page would stay held still under no drawer.
		const wide = window.matchMedia("(width >= 48rem)");
		const onWide = (): void => {
			if (wide.matches) onOpenChange(false);
		};

		document.addEventListener("keydown", onKeyDown);
		wide.addEventListener("change", onWide);
		return () => {
			document.removeEventListener("keydown", onKeyDown);
			wide.removeEventListener("change", onWide);
			document.body.style.overflow = scrolling;
		};
	}, [open, onOpenChange]);

	function close(): void {
		onOpenChange(false);
	}

	return (
		<>
			{/* The status bar takes the header's colour rather than the page's. */}
			<div aria-hidden="true" className="status-bar-edge bg-sidebar md:hidden" />
			{/* Its own buttons go while the menu is open, or the menu's close button lands on top of them. */}
			<header inert={open} className="border-border bg-sidebar flex items-center gap-3 border-b p-3 md:hidden">
				<button
					ref={openerRef}
					type="button"
					aria-expanded={open}
					aria-controls="mobile-nav"
					onClick={() => {
						onOpenChange(!open);
					}}
					className="text-muted-foreground hover:text-foreground hover:bg-card/60 rounded-card p-2 transition-colors duration-150"
				>
					<Menu size={20} aria-hidden="true" />
					<span className="sr-only">{t("nav.menu")}</span>
				</button>
				<BotMark src={bot?.avatarUrl} name={bot?.name ?? null} size={20} />
				<span className="font-display min-w-0 truncate text-[0.9375rem] leading-tight font-bold tracking-tight">
					{bot?.name ?? BUILT_IN_BOT_NAME}
				</span>
				<button
					type="button"
					onClick={onSearch}
					className={cn(
						"text-muted-foreground hover:text-foreground hover:bg-card/60 rounded-card ml-auto p-2 transition-colors duration-150",
						open && "invisible",
					)}
				>
					<Search size={20} aria-hidden="true" />
					<span className="sr-only">{t("search.open")}</span>
				</button>
				{user !== null && (
					<Link
						to="/account"
						className={cn("hover:bg-card/60 rounded-full p-1 transition-colors duration-150", open && "invisible")}
					>
						<Avatar name={user.username} url={user.avatarUrl} size={28} seed={user.id} />
						<span className="sr-only">{t("nav.account")}</span>
					</Link>
				)}
			</header>

			{open && (
				<ScreenLayer className="z-40 md:hidden">
					{/* Not a control: Escape and the close button already cover the keyboard, and a second one is only noise in the tab order. */}
					<div aria-hidden="true" onClick={close} className="bg-background/70 motion-fade absolute inset-0" />
					<div id="mobile-nav" ref={panelRef} className="motion-fade absolute inset-y-0 left-0">
						<Sidebar
							user={user}
							bot={bot}
							guild={guild}
							guilds={guilds}
							isOwner={isOwner}
							mayGrant={mayGrant}
							expanded
							onNavigate={close}
							onSearch={onSearch}
						/>
					</div>
					<button
						type="button"
						onClick={close}
						className="text-muted-foreground hover:text-foreground absolute top-3 right-3 p-2"
					>
						<X size={20} aria-hidden="true" />
						<span className="sr-only">{t("nav.closeMenu")}</span>
					</button>
				</ScreenLayer>
			)}
		</>
	);
}
