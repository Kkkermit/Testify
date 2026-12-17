import { Hono } from "hono";
import { type ApiBindings } from "@api/context";
import { instanceConfig } from "@config/instance";
import { LENS_EVENTS, recordEvent } from "@lib/bot";
import { isPartnerPlacement } from "@testify/shared";

/**
 * The one way to the hosting partner, from the website and the bot's replies alike: it counts where the click came
 * from, with nothing about who made it, and sends the browser on. It only ever leads to the host the config names.
 */
export const partner = new Hono<ApiBindings>();

partner.get("/", (context) => {
	const hostingPartner = instanceConfig().hostingPartner;
	if (hostingPartner === null) return context.notFound();

	// A link checker's HEAD is not somebody following the link.
	if (context.req.method === "GET") {
		const from = context.req.query("from");
		recordEvent(context.get("client"), LENS_EVENTS.partnerClick, { from: isPartnerPlacement(from) ? from : "other" });
	}

	context.header("Cache-Control", "no-store");
	context.header("X-Robots-Tag", "noindex, nofollow");
	return context.redirect(hostingPartner.url, 302);
});
