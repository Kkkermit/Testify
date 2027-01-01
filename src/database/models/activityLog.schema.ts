import { model, Schema } from "mongoose";
import {
	ACTIVITY_KINDS,
	ACTIVITY_LIMITS,
	ACTIVITY_OUTCOMES,
	ACTIVITY_SURFACES,
	type ActivityKind,
	type ActivityOption,
	type ActivityOutcome,
	type ActivitySurface,
} from "@testify/shared";

/** Everything done with the bot and the dashboard, for the owner console's Audit tab: bot-wide, and kept 30 days. */
export interface ActivityRecord {
	at: Date;
	kind: ActivityKind;
	developer: boolean;
	outcome: ActivityOutcome;
	reason: string | null;
	/** Left out of an entry that worked, so most rows carry neither. */
	detail?: string;
	reference?: string;
	actorId: string;
	actorTag: string;
	/** Null in a direct message, and for an owner-console action. */
	guildId: string | null;
	channelId: string | null;
	surface: ActivitySurface | null;
	name: string;
	options: ActivityOption[];
	summary: string | null;
	durationMs: number | null;
}

const optionSchema = new Schema<ActivityOption>(
	{ name: { type: String, required: true }, value: { type: String, default: null } },
	{ _id: false },
);

const activitySchema = new Schema<ActivityRecord>(
	{
		at: { type: Date, required: true },
		kind: { type: String, enum: ACTIVITY_KINDS, required: true },
		developer: { type: Boolean, required: true, default: false },
		outcome: { type: String, enum: ACTIVITY_OUTCOMES, required: true },
		reason: { type: String, default: null },
		detail: { type: String },
		reference: { type: String },
		actorId: { type: String, required: true },
		actorTag: { type: String, required: true },
		guildId: { type: String, default: null },
		channelId: { type: String, default: null },
		surface: { type: String, enum: ACTIVITY_SURFACES, default: null },
		name: { type: String, required: true },
		options: { type: [optionSchema], default: [] },
		summary: { type: String, default: null },
		durationMs: { type: Number, default: null },
	},
	{ versionKey: false },
);

// Pages are read newest first by _id, whose own index serves the unfiltered list; these serve a person or a server.
activitySchema.index({ actorId: 1, _id: -1 });
activitySchema.index({ guildId: 1, _id: -1 });
activitySchema.index({ at: 1 }, { expireAfterSeconds: ACTIVITY_LIMITS.keepDays * 24 * 60 * 60 });

export const ActivityLog = model<ActivityRecord>("activitylog", activitySchema);
