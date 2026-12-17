import { model, Schema } from "mongoose";
import {
	ACTIVITY_DEFAULTS,
	type ActivitySettings,
	MUSIC_SOURCE_CHOICES,
	type MusicSourceChoice,
} from "@testify/shared";

/** Settings the bot's owner makes for every server at once: a single row, keyed `GLOBAL`. */
export interface BotSettingsRecord {
	scope: string;
	musicSources: MusicSourceChoice;
	/** Which kinds the audit trail records; absent on a row written before it existed. */
	activity?: Partial<ActivitySettings>;
	updatedBy: string | null;
	createdAt: Date;
	updatedAt: Date;
}

const botSettingsSchema = new Schema<BotSettingsRecord>(
	{
		scope: { type: String, required: true, unique: true },
		musicSources: { type: String, enum: MUSIC_SOURCE_CHOICES, required: true, default: "both" },
		activity: {
			commands: { type: Boolean, default: ACTIVITY_DEFAULTS.commands },
			components: { type: Boolean, default: ACTIVITY_DEFAULTS.components },
			dashboard: { type: Boolean, default: ACTIVITY_DEFAULTS.dashboard },
			directMessages: { type: Boolean, default: ACTIVITY_DEFAULTS.directMessages },
		},
		updatedBy: { type: String, default: null },
	},
	{ timestamps: true },
);

export const BotSettingsConfig = model<BotSettingsRecord>("botsettings", botSettingsSchema);
