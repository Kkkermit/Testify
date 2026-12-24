import { model, Schema } from "mongoose";
import { type AuditRoute } from "@testify/shared";

export interface AuditLogSettings {
	guildId: string;
	channelId: string;
	enabledLogs: string[];
	/** The groups and events with a channel of their own, instead of `channelId`. */
	routes: AuditRoute[];
	createdAt: Date;
	updatedAt: Date;
}

const auditLogSchema = new Schema<AuditLogSettings>(
	{
		guildId: { type: String, required: true, unique: true },
		channelId: { type: String, required: true },
		enabledLogs: { type: [String], required: true, default: ["all"] },
		routes: {
			type: [
				new Schema(
					{ scope: { type: String, required: true }, channelId: { type: String, required: true } },
					{ _id: false },
				),
			],
			default: [],
		},
	},
	{ timestamps: true },
);

export const AuditLogConfig = model<AuditLogSettings>("AuditLogs", auditLogSchema);
