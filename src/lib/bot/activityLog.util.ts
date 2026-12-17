import { type ContextMenuCommandInteraction } from "discord.js";
import { type Logger } from "pino";
import { SECOND_MS } from "@config/constants";
import { type ComponentInteraction } from "@core/button";
import { type TestifyClient } from "@core/client";
import { chosenSubcommand, type Command, type CommandInput, givenOptions } from "@core/command";
import { toError } from "@core/errors";
import { type ActivityRecord } from "@database/models/activityLog.schema";
import { appendActivity } from "@database/repositories/activityRepository";
import { getActivitySettings } from "@database/repositories/botSettingsRepository";
import { truncate } from "@lib/format/format.util";
import {
	ACTIVITY_DEFAULTS,
	ACTIVITY_LIMITS,
	type ActivityOutcome,
	type ActivitySettings,
	type ActivitySurface,
} from "@testify/shared";

/** The audit trail: everything done with the bot and the dashboard, for the owner console's Audit tab. */

export const ACTIVITY_RECORDER = {
	flushMs: 5 * SECOND_MS,
	/** Entries held while the database is away before the oldest go. */
	maxWaiting: 5_000,
} as const;

/** Which switch an entry answers to; null is recorded whatever the switches say. */
type Switch = keyof ActivitySettings | null;

interface Queued {
	entry: ActivityRecord;
	answersTo: Switch;
}

export class ActivityRecorder {
	private waiting: Queued[] = [];
	private dropped = 0;
	private failing = false;
	/** The flush between taking the queue and writing it, which Delete my data has to wait out. */
	private writing: Promise<void> | null = null;
	/** People erased while a flush was under way, whom it leaves out of what it writes. */
	private readonly forgotten = new Set<string>();

	constructor(private readonly readSettings: () => Promise<ActivitySettings> = getActivitySettings) {}

	start(client: TestifyClient): void {
		client.timers.every("activity-log", ACTIVITY_RECORDER.flushMs, () => this.flush(client.logger));
	}

	/** Queues one entry and returns: the switches are read once a flush, so nothing a person does waits on them. */
	record(entry: ActivityRecord, answersTo: Switch): void {
		this.waiting.push({ entry, answersTo });
		this.bound();
	}

	async flush(logger: Logger): Promise<void> {
		if (this.waiting.length === 0) return;

		const queued = this.waiting;
		this.waiting = [];
		const run = this.write(queued, logger);
		this.writing = run;
		try {
			await run;
		} finally {
			if (this.writing === run) this.writing = null;
		}
	}

	private async write(queued: Queued[], logger: Logger): Promise<void> {
		const settings = await this.switches(logger);
		const batch = queued.filter(
			({ entry, answersTo }) => !this.forgotten.has(entry.actorId) && (answersTo === null || settings[answersTo]),
		);
		if (batch.length === 0) return;

		try {
			await appendActivity(batch.map(({ entry }) => entry));
			if (this.failing || this.dropped > 0) {
				logger.info({ dropped: this.dropped }, "[ACTIVITY] The audit trail is being written again.");
			}
			this.failing = false;
			this.dropped = 0;
		} catch (error) {
			this.waiting = [...batch, ...this.waiting];
			this.bound();
			if (!this.failing) {
				logger.warn(
					{ err: toError(error) },
					"[ACTIVITY] The audit trail could not be written. Entries are held in memory until the database answers.",
				);
			}
			this.failing = true;
		}
	}

	async close(logger: Logger): Promise<void> {
		await this.flush(logger);
	}

	/**
	 * Delete my data reaches what has not been written yet too, and a write already under way: that one leaves them out,
	 * or has finished before this returns, so the erasure that follows deletes what it wrote.
	 */
	async forget(userId: string): Promise<void> {
		const drop = (): void => {
			this.waiting = this.waiting.filter(({ entry }) => entry.actorId !== userId);
		};
		drop();
		this.forgotten.add(userId);
		try {
			await Promise.allSettled([this.writing]);
		} finally {
			this.forgotten.delete(userId);
			// A write that failed puts its batch back.
			drop();
		}
	}

	/** For the tests. */
	pending(): readonly ActivityRecord[] {
		return this.waiting.map(({ entry }) => entry);
	}

	/** A switch that cannot be read counts as on: an entry kept by mistake expires, one lost is gone. */
	private async switches(logger: Logger): Promise<ActivitySettings> {
		try {
			return await this.readSettings();
		} catch (error) {
			logger.debug({ err: toError(error) }, "[ACTIVITY] The recording switches could not be read; using the defaults.");
			return ACTIVITY_DEFAULTS;
		}
	}

	/** Past the bound the oldest go, and how many is said when writing works again. */
	private bound(): void {
		const over = this.waiting.length - ACTIVITY_RECORDER.maxWaiting;
		if (over <= 0) return;
		this.waiting.splice(0, over);
		this.dropped += over;
	}
}

export const activityRecorder = new ActivityRecorder();

function commandName(input: CommandInput, command: Command): string {
	const subcommand = chosenSubcommand(input, command);
	return subcommand === null ? command.name : `${command.name} ${subcommand}`;
}

/** What a command was given, each value cut to a length a page can show; `/eval`'s code keeps more of itself. */
function optionsOf(input: CommandInput, command: Command): ActivityRecord["options"] {
	const max = command.ownerOnly === true ? ACTIVITY_LIMITS.maxCode : ACTIVITY_LIMITS.maxValue;
	return givenOptions(input, command).map(({ name, value }) => ({
		name,
		value: value === null ? null : truncate(value, max),
	}));
}

/** A command run or refused, on either surface; an owner-only one is recorded whatever the switches say. */
export function recordCommandActivity(
	input: CommandInput,
	command: Command,
	run: {
		surface: Extract<ActivitySurface, "slash" | "prefix">;
		outcome: ActivityOutcome;
		reason?: string;
		durationMs?: number;
		channelId: string | null;
	},
): void {
	const developer = command.ownerOnly === true;
	activityRecorder.record(
		{
			at: new Date(),
			kind: "command",
			developer,
			outcome: run.outcome,
			reason: run.reason ?? null,
			actorId: input.user.id,
			actorTag: input.user.username,
			guildId: input.guildId,
			channelId: run.channelId,
			surface: run.surface,
			name: commandName(input, command),
			options: optionsOf(input, command),
			summary: null,
			durationMs: run.durationMs ?? null,
		},
		developer ? null : "commands",
	);
}

export function recordMenuActivity(
	interaction: ContextMenuCommandInteraction,
	run: { ok: boolean; durationMs: number },
): void {
	activityRecorder.record(
		{
			at: new Date(),
			kind: "command",
			developer: false,
			outcome: run.ok ? "ok" : "failed",
			reason: null,
			actorId: interaction.user.id,
			actorTag: interaction.user.username,
			guildId: interaction.guildId,
			channelId: interaction.channelId,
			surface: "menu",
			name: interaction.commandName,
			options: [],
			summary: null,
			durationMs: run.durationMs,
		},
		"commands",
	);
}

function surfaceOf(interaction: ComponentInteraction): ActivitySurface {
	if (interaction.isModalSubmit()) return "form";
	return interaction.isButton() ? "button" : "select";
}

/** A button, form or menu, named by its handler and action: never what the handler packed into the rest of its ID. */
export function recordComponentActivity(
	interaction: ComponentInteraction,
	run: { id: string; action: string | null; ok: boolean; durationMs: number },
): void {
	activityRecorder.record(
		{
			at: new Date(),
			kind: "component",
			developer: false,
			outcome: run.ok ? "ok" : "failed",
			reason: null,
			actorId: interaction.user.id,
			actorTag: interaction.user.username,
			guildId: interaction.guildId,
			channelId: interaction.channelId,
			surface: surfaceOf(interaction),
			name: run.action === null || run.action === "" ? run.id : `${run.id} · ${run.action}`,
			options: [],
			summary: null,
			durationMs: run.durationMs,
		},
		"components",
	);
}

/** A change written on the dashboard, or an owner-console action, which is recorded whatever the switches say. */
export function recordDashboardActivity(change: {
	actorId: string;
	actorTag: string;
	guildId: string | null;
	action: string;
	summary: string;
}): void {
	const fromConsole = change.guildId === null;
	activityRecorder.record(
		{
			at: new Date(),
			kind: fromConsole ? "console" : "dashboard",
			developer: false,
			outcome: "ok",
			reason: null,
			actorId: change.actorId,
			actorTag: change.actorTag,
			guildId: change.guildId,
			channelId: null,
			surface: "dashboard",
			name: change.action,
			options: [],
			summary: truncate(change.summary, ACTIVITY_LIMITS.maxValue),
			durationMs: null,
		},
		fromConsole ? null : "dashboard",
	);
}
