import { type ComponentType, lazy, type LazyExoticComponent, Suspense } from "react";
import { createBrowserRouter } from "react-router";
import { AppShell } from "@/app/AppShell";
import { OwnerRouteError } from "@/app/OwnerRouteError";
import { RequireAuth } from "@/app/RequireAuth";
import { RequireGuild } from "@/app/RequireGuild";
import { RequireOwner } from "@/app/RequireOwner";
import { RouteError } from "@/app/RouteError";
import { ScrollMemory } from "@/app/ScrollMemory";
import { PageSkeleton } from "@/components/primitives";
// Eager: the route error screen already needs it, so a chunk of its own would save nothing.
import { NotFoundPage } from "@/features/not-found/NotFoundPage";
import { SiteShell } from "@/features/site/SiteShell";
import { loadWords } from "@/i18n";
import { followTrails } from "@/lib/trail";

const GuildPickerPage = page(async () => import("@/features/guilds/GuildPickerPage"), "GuildPickerPage");
const ComparePage = page(async () => import("@/features/compare/ComparePage"), "ComparePage");
const GuildOverviewPage = page(async () => import("@/features/guild-overview/GuildOverviewPage"), "GuildOverviewPage");
const LevellingPage = page(async () => import("@/features/levelling/LevellingPage"), "LevellingPage");
const WelcomePage = page(async () => import("@/features/welcome/WelcomePage"), "WelcomePage");
const AuditLogPage = page(async () => import("@/features/audit-log/AuditLogPage"), "AuditLogPage");
const TermsPage = legalPage("TERMS");
const PrivacyPage = legalPage("PRIVACY");
const SignInPage = page(async () => import("@/features/auth/SignInPage"), "SignInPage");
const SettingsPage = page(async () => import("@/features/settings/SettingsPage"), "SettingsPage");
const AutomodPage = page(async () => import("@/features/automod/AutomodPage"), "AutomodPage");
const StickyPage = page(async () => import("@/features/sticky/StickyPage"), "StickyPage");
const CasesPage = page(async () => import("@/features/cases/CasesPage"), "CasesPage");
const BirthdaysPage = page(async () => import("@/features/birthdays/BirthdaysPage"), "BirthdaysPage");
const RaidPage = page(async () => import("@/features/raid-protection/RaidPage"), "RaidPage");
const HoneypotPage = page(async () => import("@/features/honeypot/HoneypotPage"), "HoneypotPage");
const BansPage = page(async () => import("@/features/bans/BansPage"), "BansPage");
const AnnouncementsPage = page(async () => import("@/features/announcements/AnnouncementsPage"), "AnnouncementsPage");
const ChannelToolsPage = page(async () => import("@/features/channel-tools/ChannelToolsPage"), "ChannelToolsPage");
const ScheduledMessagesPage = page(
	async () => import("@/features/scheduled-messages/ScheduledMessagesPage"),
	"ScheduledMessagesPage",
);
const AutoRespondersPage = page(
	async () => import("@/features/auto-responders/AutoRespondersPage"),
	"AutoRespondersPage",
);
const RoleMenusPage = page(async () => import("@/features/role-menus/RoleMenusPage"), "RoleMenusPage");
const IdeasPage = page(async () => import("@/features/ideas/IdeasPage"), "IdeasPage");
const BanAppealsPage = page(async () => import("@/features/appeals/BanAppealsPage"), "BanAppealsPage");
const AppealBanPage = page(async () => import("@/features/appeals/AppealBanPage"), "AppealBanPage");
const ModmailPage = page(async () => import("@/features/modmail/ModmailPage"), "ModmailPage");
const InvitesPage = page(async () => import("@/features/invites/InvitesPage"), "InvitesPage");
const EconomyPage = page(async () => import("@/features/economy/EconomyPage"), "EconomyPage");
const BackupPage = page(async () => import("@/features/backup/BackupPage"), "BackupPage");
const AccessPage = page(async () => import("@/features/access/AccessPage"), "AccessPage");
const AccessPersonPage = page(async () => import("@/features/access/AccessPersonPage"), "AccessPersonPage");
const StarboardPage = page(async () => import("@/features/starboard/StarboardPage"), "StarboardPage");
const ChannelPage = page(async () => import("@/features/channels/ChannelPage"), "ChannelPage");
const InboxPage = page(async () => import("@/features/inbox/InboxPage"), "InboxPage");
const WeekPage = page(async () => import("@/features/week/WeekPage"), "WeekPage");
const RolesPage = page(async () => import("@/features/roles/RolesPage"), "RolesPage");
const RolePage = page(async () => import("@/features/roles/RolePage"), "RolePage");
const ChannelsPage = page(async () => import("@/features/channels/ChannelsPage"), "ChannelsPage");
const TempVoicePage = page(async () => import("@/features/temp-voice/TempVoicePage"), "TempVoicePage");
const TreasurePage = page(async () => import("@/features/treasure/TreasurePage"), "TreasurePage");
const MusicPage = page(async () => import("@/features/music/MusicPage"), "MusicPage");
const CasinoPage = page(async () => import("@/features/casino/CasinoPage"), "CasinoPage");
const TicketsPage = page(async () => import("@/features/tickets/TicketsPage"), "TicketsPage");
const TranscriptPage = page(async () => import("@/features/tickets/TranscriptPage"), "TranscriptPage");
const WarningsPage = page(async () => import("@/features/warnings/WarningsPage"), "WarningsPage");
const ChangesPage = page(async () => import("@/features/changes/ChangesPage"), "ChangesPage");
const InsightsPage = page(async () => import("@/features/insights/InsightsPage"), "InsightsPage");
const BotStatsPage = page(async () => import("@/features/bot-stats/BotStatsPage"), "BotStatsPage");
const MemberCountPage = page(async () => import("@/features/member-count/MemberCountPage"), "MemberCountPage");
const GiveawaysPage = page(async () => import("@/features/giveaways/GiveawaysPage"), "GiveawaysPage");
const LotteryPage = page(async () => import("@/features/lottery/LotteryPage"), "LotteryPage");
const MembersPage = page(async () => import("@/features/members/MembersPage"), "MembersPage");
const MemberDetailPage = page(async () => import("@/features/members/MemberDetailPage"), "MemberDetailPage");
const CommandsPage = page(async () => import("@/features/commands/CommandsPage"), "CommandsPage");
const OwnerPage = page(
	async () => (await Promise.all([import("@/features/owner/OwnerPage"), loadWords("owner")]))[0],
	"OwnerPage",
);
const HelpPage = page(async () => import("@/features/help/HelpPage"), "HelpPage");
const StatusPage = page(async () => import("@/features/status/StatusPage"), "StatusPage");
const NotificationsPage = page(async () => import("@/features/notices/NotificationsPage"), "NotificationsPage");
const AccountPage = page(async () => import("@/features/account/AccountPage"), "AccountPage");
const AppearancePage = page(async () => import("@/features/appearance/AppearancePage"), "AppearancePage");
const LandingPage = page(async () => import("@/features/site/LandingPage"), "LandingPage");
const DocsPage = page(async () => import("@/features/docs/DocsPage"), "DocsPage");
const SourcePage = page(async () => import("@/features/source/SourcePage"), "SourcePage");

function page<Name extends string, Props extends object>(
	load: () => Promise<Record<Name, ComponentType<Props>>>,
	name: Name,
): LazyExoticComponent<ComponentType<Props>> {
	return lazy<ComponentType<Props>>(async () => ({ default: (await load())[name] }));
}

/** Each document and its words come with the page that prints it. */
function legalPage(name: "PRIVACY" | "TERMS"): LazyExoticComponent<ComponentType> {
	return lazy(async () => {
		const [{ LegalPage }, documents] = await Promise.all([
			import("@/features/legal/LegalPage"),
			import("@/features/legal/legal.content"),
			loadWords("legal"),
		]);
		return { default: () => <LegalPage document={documents[name]} /> };
	});
}

function lazily(element: React.JSX.Element): React.JSX.Element {
	return <Suspense fallback={<PageSkeleton />}>{element}</Suspense>;
}

/** For a page whose frame gives it no margins. */
function lazilyFramed(element: React.JSX.Element): React.JSX.Element {
	return <Suspense fallback={<PageSkeleton framed />}>{element}</Suspense>;
}

export const routes = [
	{
		element: <SiteShell />,
		children: [
			{ path: "/", element: lazilyFramed(<LandingPage />) },
			{ path: "/de", element: lazilyFramed(<LandingPage locale="de" />) },
			{ path: "/es", element: lazilyFramed(<LandingPage locale="es" />) },
			{ path: "/fr", element: lazilyFramed(<LandingPage locale="fr" />) },
			{ path: "/it", element: lazilyFramed(<LandingPage locale="it" />) },
			{ path: "/ja", element: lazilyFramed(<LandingPage locale="ja" />) },
			{ path: "/nl", element: lazilyFramed(<LandingPage locale="nl" />) },
			{ path: "/ru", element: lazilyFramed(<LandingPage locale="ru" />) },
			{ path: "/docs", element: lazilyFramed(<DocsPage />) },
			{ path: "/docs/:slug", element: lazilyFramed(<DocsPage />) },
			{ path: "/docs/guides/:articleId", element: lazilyFramed(<DocsPage />) },
			{ path: "/source-code/*", element: lazilyFramed(<SourcePage />) },
		],
	},
	{
		element: <SiteShell column />,
		children: [
			{
				errorElement: <RouteError />,
				children: [
					{ path: "/appearance", element: lazily(<AppearancePage />) },
					{ path: "/status", element: lazily(<StatusPage />) },
				],
			},
		],
	},
	{ path: "/sign-in", element: lazilyFramed(<SignInPage />) },
	{ path: "/terms", element: lazilyFramed(<TermsPage />) },
	{ path: "/privacy", element: lazilyFramed(<PrivacyPage />) },
	{
		element: <RequireAuth />,
		children: [
			{
				element: <AppShell />,
				children: [
					{
						errorElement: <RouteError />,
						children: [
							{ path: "/guilds", element: lazily(<GuildPickerPage />) },
							{ path: "/guilds/compare", element: lazily(<ComparePage />) },
							{
								element: <RequireGuild />,
								children: [
									{ path: "/guilds/:guildId", element: lazily(<GuildOverviewPage />) },
									{ path: "/guilds/:guildId/insights", element: lazily(<InsightsPage />) },
									{ path: "/guilds/:guildId/invites", element: lazily(<InvitesPage />) },
									{ path: "/guilds/:guildId/levelling", element: lazily(<LevellingPage />) },
									{ path: "/guilds/:guildId/welcome", element: lazily(<WelcomePage />) },
									{ path: "/guilds/:guildId/audit-log", element: lazily(<AuditLogPage />) },
									{ path: "/guilds/:guildId/settings", element: lazily(<SettingsPage />) },
									{ path: "/guilds/:guildId/automod", element: lazily(<AutomodPage />) },
									{ path: "/guilds/:guildId/sticky", element: lazily(<StickyPage />) },
									{ path: "/guilds/:guildId/auto-responders", element: lazily(<AutoRespondersPage />) },
									{ path: "/guilds/:guildId/birthdays", element: lazily(<BirthdaysPage />) },
									{ path: "/guilds/:guildId/cases", element: lazily(<CasesPage />) },
									{ path: "/guilds/:guildId/raid-protection", element: lazily(<RaidPage />) },
									{ path: "/guilds/:guildId/honeypot", element: lazily(<HoneypotPage />) },
									{ path: "/guilds/:guildId/bans", element: lazily(<BansPage />) },
									{ path: "/guilds/:guildId/appeals", element: lazily(<BanAppealsPage />) },
									{ path: "/guilds/:guildId/modmail", element: lazily(<ModmailPage />) },
									{ path: "/guilds/:guildId/channel-tools", element: lazily(<ChannelToolsPage />) },
									{ path: "/guilds/:guildId/announcements", element: lazily(<AnnouncementsPage />) },
									{ path: "/guilds/:guildId/scheduled-messages", element: lazily(<ScheduledMessagesPage />) },
									{ path: "/guilds/:guildId/role-menus", element: lazily(<RoleMenusPage />) },
									{ path: "/guilds/:guildId/ideas", element: lazily(<IdeasPage />) },
									{ path: "/guilds/:guildId/starboard", element: lazily(<StarboardPage />) },
									{ path: "/guilds/:guildId/channels/:channelId", element: lazily(<ChannelPage />) },
									{ path: "/guilds/:guildId/inbox", element: lazily(<InboxPage />) },
									{ path: "/guilds/:guildId/week", element: lazily(<WeekPage />) },
									{ path: "/guilds/:guildId/roles", element: lazily(<RolesPage />) },
									{ path: "/guilds/:guildId/roles/:roleId", element: lazily(<RolePage />) },
									{ path: "/guilds/:guildId/channels", element: lazily(<ChannelsPage />) },
									{ path: "/guilds/:guildId/temp-voice", element: lazily(<TempVoicePage />) },
									{ path: "/guilds/:guildId/economy", element: lazily(<EconomyPage />) },
									{ path: "/guilds/:guildId/backup", element: lazily(<BackupPage />) },
									{ path: "/guilds/:guildId/access", element: lazily(<AccessPage />) },
									{ path: "/guilds/:guildId/access/:userId", element: lazily(<AccessPersonPage />) },
									{ path: "/guilds/:guildId/treasure", element: lazily(<TreasurePage />) },
									{ path: "/guilds/:guildId/music", element: lazily(<MusicPage />) },
									{ path: "/guilds/:guildId/casino", element: lazily(<CasinoPage />) },
									{ path: "/guilds/:guildId/tickets", element: lazily(<TicketsPage />) },
									{
										path: "/guilds/:guildId/tickets/transcripts/:transcriptId",
										element: lazily(<TranscriptPage />),
									},
									{ path: "/guilds/:guildId/warnings", element: lazily(<WarningsPage />) },
									{ path: "/guilds/:guildId/changes", element: lazily(<ChangesPage />) },
									{ path: "/guilds/:guildId/bot-stats", element: lazily(<BotStatsPage />) },
									{ path: "/guilds/:guildId/member-count", element: lazily(<MemberCountPage />) },
									{ path: "/guilds/:guildId/lottery", element: lazily(<LotteryPage />) },
									{ path: "/guilds/:guildId/giveaways", element: lazily(<GiveawaysPage />) },
									{ path: "/guilds/:guildId/members", element: lazily(<MembersPage />) },
									{ path: "/guilds/:guildId/members/:userId", element: lazily(<MemberDetailPage />) },
									{ path: "/guilds/:guildId/commands", element: lazily(<CommandsPage />) },
								],
							},
							{ path: "/commands", element: lazily(<CommandsPage />) },
							{ path: "/help", element: lazily(<HelpPage />) },
							{ path: "/notifications", element: lazily(<NotificationsPage />) },
							{ path: "/account", element: lazily(<AccountPage />) },
							{ path: "/appeals", element: lazily(<AppealBanPage />) },
							{
								element: <RequireOwner />,
								children: [{ path: "/owner", element: lazily(<OwnerPage />), errorElement: <OwnerRouteError /> }],
							},
						],
					},
				],
			},
		],
	},
	{ path: "*", element: <NotFoundPage /> },
];

export const router = createBrowserRouter([
	{ element: <ScrollMemory />, errorElement: <RouteError standalone />, children: routes },
]);

followTrails(router);
