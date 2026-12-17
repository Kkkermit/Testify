import { type HostingPartner, partnerHref, type PartnerPlacement } from "@testify/shared";
import { useTranslation } from "react-i18next";
import { INLINE_TARGET } from "@/components/primitives/targetStyles";
import { partnerArt } from "@/features/site/partnerArt";
import { cn } from "@/lib/cn";

const FOCUS = "focus-visible:outline-ring rounded-field focus-visible:outline-2 focus-visible:outline-offset-2";

/**
 * The host's badge when this site carries its artwork, its name in words when it does not. It leads through the
 * site's counted redirect, which says where the click came from and sends the browser on to the host.
 */
export function PartnerLink({
	partner,
	placement,
}: {
	partner: HostingPartner;
	placement: PartnerPlacement;
}): React.JSX.Element {
	const { t } = useTranslation();
	const art = partnerArt(partner.url);
	const href = partnerHref(placement);

	if (art === null) {
		return (
			<a
				href={href}
				rel="sponsored noreferrer"
				className={cn(INLINE_TARGET, FOCUS, "hover:text-accent self-start text-sm font-medium underline")}
			>
				{t("site.partner.link", { name: partner.name })}
			</a>
		);
	}

	// Both themes' badges are in the page and CSS shows one, so the name is on the link rather than on either picture.
	return (
		<a
			href={href}
			rel="sponsored noreferrer"
			aria-label={t("site.partner.badge", { name: partner.name })}
			className={cn(FOCUS, "inline-flex max-w-full self-start")}
		>
			<img src={art.badgeLight} alt="" width={254} height={36} className="for-light h-auto max-w-full" />
			<img src={art.badgeDark} alt="" width={254} height={36} className="for-dark h-auto max-w-full" />
		</a>
	);
}
