import { model, Schema } from "mongoose";
import {
	DEFAULT_HONEYPOT,
	HONEYPOT_CLEANUP_HOURS,
	HONEYPOT_EXEMPT,
	HONEYPOT_LIMITS,
	type HoneypotCleanup,
	type HoneypotExempt,
} from "@testify/shared";

/** A server's trap channel and what it does. How many it caught is counted; who they were is only in the cases. */
export interface HoneypotRecord {
	guildId: string;
	enabled: boolean;
	channelId: string | null;
	exemptPermission: HoneypotExempt;
	cleanupHours: HoneypotCleanup;
	message: string;
	/** The warning in the channel, so it is edited or taken down rather than posted twice. */
	warningChannelId: string | null;
	warningMessageId: string | null;
	caught: number;
	lastCaughtAt: Date | null;
	updatedBy: string | null;
	createdAt: Date;
	updatedAt: Date;
}

const honeypotSchema = new Schema<HoneypotRecord>(
	{
		guildId: { type: String, required: true, unique: true },
		enabled: { type: Boolean, default: DEFAULT_HONEYPOT.enabled },
		channelId: { type: String, default: null },
		exemptPermission: { type: String, enum: HONEYPOT_EXEMPT, default: DEFAULT_HONEYPOT.exemptPermission },
		cleanupHours: { type: Number, enum: HONEYPOT_CLEANUP_HOURS, default: DEFAULT_HONEYPOT.cleanupHours },
		message: { type: String, default: DEFAULT_HONEYPOT.message, maxlength: HONEYPOT_LIMITS.maxMessage },
		warningChannelId: { type: String, default: null },
		warningMessageId: { type: String, default: null },
		caught: { type: Number, default: 0 },
		lastCaughtAt: { type: Date, default: null },
		updatedBy: { type: String, default: null },
	},
	{ timestamps: true },
);

export const HoneypotConfig = model<HoneypotRecord>("honeypotsettings", honeypotSchema);
