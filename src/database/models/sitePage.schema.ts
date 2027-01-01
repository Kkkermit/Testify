import { model, Schema } from "mongoose";

/** A public page of the website as it was last published, which is how the sitemap knows when each one changed. */
export interface SitePageRecord {
	/** Its whole address, so a site that moves tells search engines about every page again. */
	url: string;
	hash: string;
	changedAt: Date;
	/** Whether IndexNow has been sent this version. */
	announced: boolean;
}

const sitePageSchema = new Schema<SitePageRecord>({
	url: { type: String, required: true, unique: true },
	hash: { type: String, required: true },
	changedAt: { type: Date, required: true },
	announced: { type: Boolean, required: true, default: false },
});

export const SitePage = model<SitePageRecord>("sitepage", sitePageSchema);
