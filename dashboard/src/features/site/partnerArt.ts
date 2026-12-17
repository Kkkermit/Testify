import blipHostScene from "@/assets/partners/bliphost/crew-scene.svg";
import blipHostBadgeDark from "@/assets/partners/bliphost/partner-dark.svg";
import blipHostBadgeLight from "@/assets/partners/bliphost/partner-light.svg";

/** A host's own artwork from its brand page, served from this site so the Content-Security-Policy stays as it is. */
export interface PartnerArt {
	badgeLight: string;
	badgeDark: string;
	scene: string;
}

/** Keyed by where a partner's link leads, so one host's artwork never appears beside another host's name. */
const ART_BY_HOST: ReadonlyMap<string, PartnerArt> = new Map([
	["bliphost.com", { badgeLight: blipHostBadgeLight, badgeDark: blipHostBadgeDark, scene: blipHostScene }],
]);

export function partnerArt(url: string): PartnerArt | null {
	if (!URL.canParse(url)) return null;

	return ART_BY_HOST.get(new URL(url).hostname.replace(/^www\./, "")) ?? null;
}
