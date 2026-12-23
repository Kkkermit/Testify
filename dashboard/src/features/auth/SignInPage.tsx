import { returnTo as returnToSchema } from "@testify/shared";
import { Trans, useTranslation } from "react-i18next";
import { Link, useSearchParams } from "react-router";
import { BotBanner } from "@/components/brand/BotBanner";
import { BotMark } from "@/components/brand/BotMark";
import { LanguageSelect } from "@/components/form/LanguageSelect";
import { Button, Card, PAGE_TITLE, Skeleton } from "@/components/primitives";
import { SetupNeeded } from "@/features/auth/SetupNeeded";
import { useBotLook } from "@/features/auth/useBot";
import { useSetup } from "@/features/auth/useMe";
import { DashboardOff } from "@/features/site/components/DashboardOff";
import { useSite } from "@/features/site/useSite";
import { usePageTitle } from "@/hooks/usePageTitle";
import { type TranslationKey } from "@/i18n";
import { cn } from "@/lib/cn";
import { hardRedirect } from "@/lib/redirect";

/** About as wide as a bot's name, standing in for it until it is known. */
const NAME_SPACE = "\u00a0".repeat(12);

function outcomeOf(params: URLSearchParams): TranslationKey | null {
	if (params.get("denied") !== null) return "auth.cancelled";
	const error = params.get("error");
	if (error === "ended") return "auth.sessionEnded";
	if (error === "state") return "auth.signInStale";
	return error === null ? null : "auth.signInFailed";
}

export function SignInPage(): React.JSX.Element {
	const { t } = useTranslation();
	usePageTitle(t("auth.title"));
	const [params] = useSearchParams();
	const setup = useSetup();
	const bot = useBotLook();
	const site = useSite();
	// The server refuses any other address, which would end the sign-in on an error rather than on a page.
	const asked = params.get("returnTo");
	const returnTo = asked !== null && returnToSchema.safeParse(asked).success ? asked : "/guilds";
	const name = bot.name ?? NAME_SPACE;
	// The sentences naming the bot hold their place until its name is known, so nothing moves when it arrives.
	const waiting = bot.name === null;
	const outcome = outcomeOf(params);

	if (site.data?.dashboard === false) return <DashboardOff />;
	if (setup.data?.configured === false)
		return <SetupNeeded missing={setup.data.missing} redirectUri={setup.data.redirectUri} />;

	return (
		<main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-6 p-6">
			<LanguageSelect className="self-end" />

			<Card padding="none" className="overflow-hidden">
				<BotBanner src={bot.bannerUrl} accent={bot.accentColour} className="h-24" />

				{/* Positioned, or the banner — which is — paints over the avatar lifted into it. */}
				<div className="relative flex flex-col gap-4 p-6">
					{/* Only the picture is lifted into the banner: the banner is any image, so no text is drawn over it. */}
					<BotMark
						src={bot.avatarUrl}
						name={bot.name}
						size={64}
						className="ring-card rounded-tile -mt-12 self-start ring-4"
					/>
					{waiting ? (
						<>
							<h1 className="sr-only">{t("auth.signIn")}</h1>
							<Skeleton className="h-[35px] w-40" />
						</>
					) : (
						<h1 className={PAGE_TITLE}>{name}</h1>
					)}

					<p
						aria-hidden={waiting}
						className={cn(
							"text-muted-foreground text-sm",
							waiting && "bg-muted skeleton-sheen rounded-card text-transparent",
						)}
					>
						{t("auth.configureBody", { name })}
					</p>

					{outcome !== null && (
						<p className="text-warning text-sm" role="status">
							{t(outcome)}
						</p>
					)}

					<Button
						className="w-full"
						onClick={() => {
							hardRedirect(`/api/auth/login?returnTo=${encodeURIComponent(returnTo)}`);
						}}
					>
						{t("auth.signInWith")}
					</Button>

					<p className={cn("text-muted-foreground text-xs", waiting && "invisible")}>
						<Trans
							i18nKey="auth.scopes"
							values={{ name }}
							components={{ scope: <strong className="text-foreground" /> }}
						/>
					</p>
				</div>
			</Card>

			<p className={cn("text-muted-foreground text-xs", waiting && "invisible")}>
				<Trans
					i18nKey="auth.agree"
					values={{ name }}
					components={{
						terms: <Link to="/terms" className="hover:text-foreground underline" />,
						privacy: <Link to="/privacy" className="hover:text-foreground underline" />,
					}}
				/>
			</p>
		</main>
	);
}
