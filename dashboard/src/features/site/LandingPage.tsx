import commandList from "@repo/docs/commands.md?raw";
import { DEFAULT_PREFIX, type HostingPartner, inviteUrl } from "@testify/shared";
import { ArrowRight, ChevronDown } from "lucide-react";
import { useMemo } from "react";
import { Trans, useTranslation } from "react-i18next";
import { Link, useLocation } from "react-router";
import { Button, Card, CARD_HEADING, DividedList, SectionHeading, Skeleton } from "@/components/primitives";
import { INLINE_TARGET } from "@/components/primitives/targetStyles";
import { featureLook } from "@/config/features";
import { useBot } from "@/features/auth/useBot";
import { useMe } from "@/features/auth/useMe";
import { commandTotal, withoutSwitchedOff } from "@/features/docs/commandList.utils";
import { Composer } from "@/features/site/components/Composer";
import { LanguageLinks } from "@/features/site/components/LanguageLinks";
import { PartnerLink } from "@/features/site/components/PartnerLink";
import { paletteFrom } from "@/features/site/composer.utils";
import { FEATURES, QUESTIONS, SELF_HOST_STEPS, shownFeatures, START_EXAMPLES } from "@/features/site/landing.content";
import { partnerArt } from "@/features/site/partnerArt";
import { useFeaturesOff } from "@/features/site/useFeaturesOff";
import { useLanguageHome } from "@/features/site/useLanguageHome";
import { useSite } from "@/features/site/useSite";
import { usePageTitle } from "@/hooks/usePageTitle";
import { type Locale } from "@/i18n";
import { rememberedBotName } from "@/lib/brand";
import { cn } from "@/lib/cn";
import { hardRedirect } from "@/lib/redirect";

const SECONDARY = cn(
	"bg-muted text-foreground hover:bg-muted/70 border-border rounded-card inline-flex min-h-11 items-center",
	"justify-center gap-2 border px-4 py-2 text-sm font-medium transition-colors duration-150",
	"focus-visible:outline-ring focus-visible:outline-2 focus-visible:outline-offset-2",
);
const PRIMARY_LINK = cn(
	"bg-primary text-primary-foreground hover:bg-primary/90 rounded-card inline-flex min-h-11 items-center",
	"justify-center gap-2 px-4 py-2 text-sm font-medium transition-colors duration-150",
	"focus-visible:outline-ring focus-visible:outline-2 focus-visible:outline-offset-2",
);
const SECTION_TITLE = "font-display text-2xl leading-tight font-bold tracking-tight";
/** The chip the dashboard's Commands screen shows a command in, so a name reads the same on both. */
const COMMAND_CHIP = "bg-muted text-muted-foreground rounded-chip px-2 py-0.5 font-mono text-xs";
/** A command named inside a sentence, as the docs set inline code. */
const INLINE_CODE = <code className="bg-muted rounded-chip px-1 py-0.5 font-mono text-[0.85em] whitespace-nowrap" />;
const TEXT_LINK = cn(INLINE_TARGET, "hover:text-accent group gap-2 text-sm font-medium");
const ARROW = "text-muted-foreground transition-transform duration-150 group-hover:translate-x-0.5";

/** `locale` is the language a language home's address names; the English home at `/` leaves it unset. */
export function LandingPage({ locale }: { locale?: Locale }): React.JSX.Element {
	const { t } = useTranslation();
	useLanguageHome(locale);
	usePageTitle(t("landing.pageTitle"));
	const site = useSite();
	const bot = useBot();
	const partner = site.data?.hostingPartner ?? null;
	const featuresOff = useFeaturesOff();
	const commands = useMemo(() => withoutSwitchedOff(commandList, featuresOff), [featuresOff]);
	const palette = useMemo(() => paletteFrom(commands), [commands]);
	const features = shownFeatures(FEATURES, featuresOff);
	const total = commandTotal(commands);
	const prefix = site.data?.defaultPrefix ?? DEFAULT_PREFIX;
	const dashboard = site.data?.dashboard === true;
	const name = bot.data?.name ?? rememberedBotName() ?? "";
	const invite = bot.data === undefined ? null : inviteUrl(bot.data.id);
	const state: unknown = useLocation().state;
	const erased = typeof state === "object" && state !== null && "erased" in state && state.erased === true;
	const analyticsLeft = erased && "analyticsLeft" in state && state.analyticsLeft === true;

	return (
		<div className="mx-auto flex w-full max-w-6xl flex-col px-4 sm:px-6">
			<section
				aria-labelledby="landing-title"
				className="grid items-center gap-6 py-10 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)] lg:py-20 [&>*]:min-w-0"
			>
				<div className="flex flex-col gap-6">
					{erased && (
						<p role="status" className="bg-card border-border rounded-card max-w-none border px-4 py-3 text-sm">
							{t(analyticsLeft ? "account.erasedAnalyticsLeft" : "account.erased")}
						</p>
					)}
					<SectionHeading>{t("landing.eyebrow")}</SectionHeading>
					<h1
						id="landing-title"
						className="font-display text-4xl leading-[1.05] font-bold tracking-tight text-balance sm:text-5xl lg:text-6xl"
					>
						{t("landing.title")}
					</h1>
					<p className="text-muted-foreground max-w-xl text-lg text-pretty">{t("landing.lede")}</p>

					{site.isPending ? (
						<Skeleton className="h-11 w-48" />
					) : site.data?.dashboard === true ? (
						<SignedInAware invite={invite} name={name} />
					) : (
						<div className="flex flex-wrap gap-3">
							{invite !== null && (
								<a href={invite} className={PRIMARY_LINK}>
									{t("landing.invite")}
								</a>
							)}
							<Link to="/docs" className={SECONDARY}>
								{t("landing.runYourOwn")}
							</Link>
						</div>
					)}
				</div>

				<Composer palette={palette} featuresOff={featuresOff} prefix={prefix} />
			</section>

			<section aria-labelledby="landing-features" className="flex flex-col gap-6 py-10">
				<h2 id="landing-features" className={SECTION_TITLE}>
					{t("landing.featuresTitle")}
				</h2>
				<ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 [&>li]:min-w-0">
					{features.map((feature) => {
						const look = featureLook(feature.look);
						const Icon = look.icon;
						return (
							<li key={feature.look}>
								<Card className="flex h-full flex-col gap-3">
									<span className="rounded-field bg-muted flex size-10 items-center justify-center">
										<Icon size={20} aria-hidden="true" className={look.tint} />
									</span>
									<h3 className={CARD_HEADING}>{t(feature.titleKey)}</h3>
									<p className="text-muted-foreground text-sm">{t(feature.bodyKey)}</p>
									<ul aria-label={t("landing.features.commandsLabel")} className="mt-auto flex flex-wrap gap-2 pt-1">
										{feature.commands.map((command) => (
											<li key={command} className={COMMAND_CHIP}>
												/{command}
											</li>
										))}
									</ul>
								</Card>
							</li>
						);
					})}
				</ul>
				{total !== null && (
					<Link to="/docs/commands" className={cn(TEXT_LINK, "self-start")}>
						{t("landing.allCommands", { count: total })}
						<ArrowRight size={14} aria-hidden="true" className={ARROW} />
					</Link>
				)}
			</section>

			<GettingStarted invite={invite} dashboard={dashboard} prefix={prefix} />

			<Questions dashboard={dashboard} />

			<section aria-label={t("landing.openSource")} className="grid grid-cols-1 gap-4 py-10 lg:grid-cols-2">
				<Card className="flex flex-col gap-4">
					<h2 className={SECTION_TITLE}>{t("landing.selfHost.title")}</h2>
					<p className="text-muted-foreground text-sm">{t("landing.selfHost.body")}</p>
					<ol className="flex flex-col gap-2">
						{SELF_HOST_STEPS.map((step, index) => (
							<li key={step.slug}>
								<Link
									to={`/docs/${step.slug}`}
									className={cn(INLINE_TARGET, "hover:text-accent group gap-3 text-sm font-medium")}
								>
									<span className="text-muted-foreground font-mono text-xs tabular-nums">{index + 1}</span>
									{t(step.labelKey)}
									<ArrowRight size={14} aria-hidden="true" className={ARROW} />
								</Link>
							</li>
						))}
					</ol>
				</Card>

				<Card className="flex flex-col gap-4">
					<h2 className={SECTION_TITLE}>{t("landing.source.title")}</h2>
					<p className="text-muted-foreground text-sm">
						{t("landing.source.body", { version: site.data?.version ?? "" })}
					</p>
					<Link to="/source-code" className={cn(SECONDARY, "mt-auto self-start")}>
						{t("landing.source.browse")}
					</Link>
				</Card>
			</section>

			{partner !== null && <PartnerBand partner={partner} />}

			<LanguageLinks />
		</div>
	);
}

/** A real sequence, so the steps are numbered: add the bot, set up what a server wants, and members use it. */
function GettingStarted({
	invite,
	dashboard,
	prefix,
}: {
	invite: string | null;
	dashboard: boolean;
	prefix: string;
}): React.JSX.Element {
	const { t } = useTranslation();
	const steps = [
		{ title: t("landing.start.addTitle"), body: t("landing.start.addBody") },
		{
			title: t("landing.start.setupTitle"),
			body: (
				<Trans
					i18nKey={dashboard ? "landing.start.setupBody" : "landing.start.setupBodyNoDashboard"}
					values={{ example: START_EXAMPLES.setup }}
					components={{ code: INLINE_CODE }}
				/>
			),
		},
		{
			title: t("landing.start.useTitle"),
			body: (
				<Trans
					i18nKey="landing.start.useBody"
					values={{ command: START_EXAMPLES.member, prefix }}
					components={{ code: INLINE_CODE }}
				/>
			),
		},
	];

	return (
		<section aria-labelledby="landing-start" className="flex flex-col gap-6 py-10">
			<h2 id="landing-start" className={SECTION_TITLE}>
				{t("landing.start.title")}
			</h2>
			<ol className="grid gap-4 md:grid-cols-3 [&>li]:min-w-0">
				{steps.map((step, index) => (
					<li key={step.title}>
						<Card className="flex h-full flex-col gap-2">
							<span aria-hidden="true" className="text-muted-foreground font-mono text-xs tabular-nums">
								{index + 1}
							</span>
							<h3 className={CARD_HEADING}>{step.title}</h3>
							<p className="text-muted-foreground text-sm">{step.body}</p>
							{index === 0 && invite !== null && (
								<a href={invite} className={cn(TEXT_LINK, "mt-auto self-start pt-1")}>
									{t("landing.invite")}
									<ArrowRight size={14} aria-hidden="true" className={ARROW} />
								</a>
							)}
						</Card>
					</li>
				))}
			</ol>
		</section>
	);
}

function Questions({ dashboard }: { dashboard: boolean }): React.JSX.Element {
	const { t } = useTranslation();
	const questions = QUESTIONS.filter((question) => dashboard || !("dashboard" in question));

	return (
		<section aria-labelledby="landing-questions" className="flex flex-col gap-6 py-10">
			<h2 id="landing-questions" className={SECTION_TITLE}>
				{t("landing.faq.title")}
			</h2>
			<DividedList className="bg-card">
				{questions.map((question) => (
					<li key={question.questionKey}>
						<details className="group">
							<summary
								className={cn(
									"flex min-h-11 cursor-pointer list-none items-center justify-between gap-4 px-4 py-3 marker:content-none",
									"hover:bg-muted/60 rounded-field font-medium transition-colors duration-150",
									"focus-visible:outline-ring focus-visible:outline-2 focus-visible:-outline-offset-2",
								)}
							>
								{t(question.questionKey)}
								<ChevronDown
									size={16}
									aria-hidden="true"
									className="text-muted-foreground shrink-0 transition-transform duration-200 ease-out group-open:rotate-180"
								/>
							</summary>
							<p className="text-muted-foreground max-w-3xl px-4 pb-4 text-sm">
								<Trans
									i18nKey={question.answerKey}
									components={{
										privacy: <Link to="/privacy" className="hover:text-foreground underline" />,
									}}
								/>
							</p>
						</details>
					</li>
				))}
			</DividedList>
			<Link to="/docs/faq" className={cn(TEXT_LINK, "self-start")}>
				{t("landing.faq.more")}
				<ArrowRight size={14} aria-hidden="true" className={ARROW} />
			</Link>
		</section>
	);
}

/** Only on a copy whose config names a host; the website ships in every copy, so it is never written in. */
function PartnerBand({ partner }: { partner: HostingPartner }): React.JSX.Element {
	const { t } = useTranslation();
	const art = partnerArt(partner.url);

	return (
		<section aria-labelledby="partner-title" className="pb-10">
			<Card className={cn("grid items-center gap-6", art !== null && "md:grid-cols-2")}>
				{art !== null && (
					<img src={art.scene} alt="" width={480} height={220} className="rounded-field h-auto max-w-full" />
				)}
				<div className="flex flex-col gap-3">
					<h2 id="partner-title" className={SECTION_TITLE}>
						{t("site.partner.title")}
					</h2>
					<p className="text-muted-foreground text-sm">{t("site.partner.body", { name: partner.name })}</p>
					<PartnerLink partner={partner} placement="home" />
					<p className="text-muted-foreground text-xs">{t("site.partner.note")}</p>
				</div>
			</Card>
		</section>
	);
}

function SignedInAware({ invite, name }: { invite: string | null; name: string }): React.JSX.Element {
	const { t } = useTranslation();
	const me = useMe();
	const signedIn = me.data !== null && me.data !== undefined;

	return (
		<div className="flex flex-col gap-3">
			<div className="flex flex-wrap gap-3">
				{/* Until the session answers neither button is right, so the place is held rather than guessed. */}
				{me.isPending ? (
					<Skeleton className="h-11 w-48" />
				) : signedIn ? (
					<Link to="/guilds" className={PRIMARY_LINK}>
						{t("site.openDashboard")}
					</Link>
				) : (
					<Button
						onClick={() => {
							hardRedirect(`/api/auth/login?returnTo=${encodeURIComponent("/guilds")}`);
						}}
					>
						{t("auth.signInWith")}
					</Button>
				)}
				{invite !== null && (
					<a href={invite} className={SECONDARY}>
						{t("landing.invite")}
					</a>
				)}
			</div>
			{!me.isPending && !signedIn && (
				<p className="text-muted-foreground text-xs">
					<Trans
						i18nKey="auth.agree"
						values={{ name }}
						components={{
							terms: <Link to="/terms" className="hover:text-foreground underline" />,
							privacy: <Link to="/privacy" className="hover:text-foreground underline" />,
						}}
					/>
				</p>
			)}
		</div>
	);
}
