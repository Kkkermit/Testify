import { type ContextMenuCommandInteraction, type User } from "discord.js";
import { MINUTE_MS, SECOND_MS } from "@config/constants";
import { type ComponentInteraction, parseCustomId } from "@core/button";
import { type TestifyClient } from "@core/client";
import { type Command, type CommandInput, commandWithSubcommand, givenOptions, unloggedValues } from "@core/command";
import { type Ending, toError } from "@core/errors";
import { type Logger } from "@core/logger";
import { reportStorageFull } from "@core/storageFull";
import { type ActivityRecord } from "@database/models/activityLog.schema";
import { appendActivity } from "@database/repositories/activityRepository";
import { getActivitySettings } from "@database/repositories/botSettingsRepository";
import { keptWhy } from "@lib/bot/whyText.util";
import { truncate } from "@lib/format/format.util";
import { ACTIVITY_DEFAULTS, ACTIVITY_LIMITS, type ActivitySettings, type ActivitySurface } from "@testify/shared";

/** The audit trail: everything done with the bot and the dashboard, for the owner console's Audit tab. */

export const ACTIVITY_RECORDER = {
	flushMs: 5 * SECOND_MS,
	/** Entries held while the database is away before the oldest go. */
	maxWaiting: 5_000,
	/** How long after somebody deletes their data nothing of theirs but an owner-only command is recorded. */
	quietAfterErasureMs: MINUTE_MS,
} as const;

type CommandSurface = Extract<ActivitySurface, "slash" | "prefix">;

/** Which switch an entry answers to; null is recorded whatever the switches say. */
type Switch = keyof ActivitySettings | null;

interface Queued {
	entry: ActivityRecord;
	answersTo: Switch;
	/** Its place in the order things were recorded, which a clock cannot give two entries in one millisecond. */
	order: number;
}

interface Erasure {
	at: number;
	/** The last entry recorded before it. */
	order: number;
}

export class ActivityRecorder {
	private waiting: Queued[] = [];
	private dropped = 0;
	private failing = false;
	private readonly writing = new Set<Promise<void>>();
	private recorded = 0;
	/** Who lately deleted their data, and when. */
	private readonly erased = new Map<string, Erasure>();

	constructor(private readonly readSettings: () => Promise<ActivitySettings> = getActivitySettings) {}

	start(client: TestifyClient): void {
		client.timers.every("activity-log", ACTIVITY_RECORDER.flushMs, () => this.flush(client.logger));
	}

	/** Queues one entry and returns: the switches are read once a flush, so nothing a person does waits on them. */
	record(entry: ActivityRecord, answersTo: Switch): void {
		// The press that deleted somebody's data is recorded after the erasure, and would name them again.
		const erasure = this.erased.get(entry.actorId);
		if (
			answersTo !== null &&
			erasure !== undefined &&
			Date.now() - erasure.at < ACTIVITY_RECORDER.quietAfterErasureMs
		) {
			return;
		}
		this.recorded += 1;
		this.waiting.push({ entry, answersTo, order: this.recorded });
		this.trimWaiting();
	}

	async flush(logger: Logger): Promise<void> {
		if (this.waiting.length === 0) return;

		const queued = this.waiting;
		this.waiting = [];
		const writing = this.write(queued, logger);
		this.writing.add(writing);
		try {
			await writing;
		} finally {
			this.writing.delete(writing);
		}
	}

	/** Never rejects: a batch the database refused waits for the next flush. */
	private async write(queued: Queued[], logger: Logger): Promise<void> {
		const settings = await this.switches(logger);
		// Somebody erased while the switches were read is left out of this write as well as the queue.
		const batch = queued.filter(
			(item) => !this.erasedSince(item) && (item.answersTo === null || settings[item.answersTo]),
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
			this.waiting = [...batch.filter((item) => !this.erasedSince(item)), ...this.waiting];
			this.trimWaiting();
			if (!this.failing && !reportStorageFull(logger, "ACTIVITY", error)) {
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

	/** Delete my data reaches what has not been written yet too; `settled` then says when nothing of theirs is on its way. */
	forget(userId: string): void {
		const now = Date.now();
		if (this.writing.size === 0) {
			for (const [person, erasure] of this.erased) {
				if (now - erasure.at >= ACTIVITY_RECORDER.quietAfterErasureMs) this.erased.delete(person);
			}
		}
		this.erased.set(userId, { at: now, order: this.recorded });
		this.waiting = this.waiting.filter(({ entry }) => entry.actorId !== userId);
	}

	/** Once every batch already on its way has landed or been refused, so an erasure after it finds what it wrote. */
	async settled(): Promise<void> {
		await Promise.all(this.writing);
	}

	/** For the tests. */
	pending(): readonly ActivityRecord[] {
		return this.waiting.map(({ entry }) => entry);
	}

	private erasedSince({ entry, order }: Queued): boolean {
		const erasure = this.erased.get(entry.actorId);
		return erasure !== undefined && order <= erasure.order;
	}

	/** A switch that cannot be read counts as on: an entry kept by mistake expires, one lost is gone. */
	private async switches(logger: Logger): Promise<ActivitySettings> {
		try {
			return await this.readSettings();
		} catch (error) {
			logger.debug(
				{ err: toError(error) },
				"[ACTIVITY] The recording switches could not be read, so the defaults are used.",
			);
			return ACTIVITY_DEFAULTS;
		}
	}

	/**
	 * Past the bound the oldest go, and how many is said when writing works again. What a switch governs goes before
	 * what is kept whatever the switches say, so a flood of clicks cannot push an attempt at `/eval` out.
	 */
	private trimWaiting(): void {
		let over = this.waiting.length - ACTIVITY_RECORDER.maxWaiting;
		if (over <= 0) return;

		const kept: Queued[] = [];
		for (const queued of this.waiting) {
			if (over > 0 && queued.answersTo !== null) over -= 1;
			else kept.push(queued);
		}
		if (over > 0) kept.splice(0, over);

		this.dropped += this.waiting.length - kept.length;
		this.waiting = kept;
	}
}

export const activityRecorder = new ActivityRecorder();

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
	run: Ending & { surface: CommandSurface; durationMs?: number; channelId: string | null },
): void {
	const developer = command.ownerOnly === true;
	activityRecorder.record(
		{
			at: new Date(),
			kind: "command",
			developer,
			outcome: run.outcome,
			...keptWhy(run.why, input, unloggedValues(input, command)),
			actorId: input.user.id,
			actorTag: input.user.username,
			guildId: input.guildId,
			channelId: run.channelId,
			surface: run.surface,
			name: commandWithSubcommand(input, command),
			options: optionsOf(input, command),
			summary: null,
			durationMs: run.durationMs ?? null,
		},
		developer ? null : "commands",
	);
}

/** A command whose feature is switched off: nothing says what its options were, so only its name is kept. */
export function recordAbsentCommand(
	input: { user: User; guildId: string | null },
	run: Ending & { surface: CommandSurface; name: string; channelId: string | null },
): void {
	activityRecorder.record(
		{
			at: new Date(),
			kind: "command",
			developer: false,
			outcome: run.outcome,
			reason: run.why?.reason ?? null,
			actorId: input.user.id,
			actorTag: input.user.username,
			guildId: input.guildId,
			channelId: run.channelId,
			surface: run.surface,
			name: run.name,
			options: [],
			summary: null,
			durationMs: null,
		},
		"commands",
	);
}

export function recordMenuActivity(
	interaction: ContextMenuCommandInteraction,
	run: Ending & { durationMs?: number },
): void {
	activityRecorder.record(
		{
			at: new Date(),
			kind: "command",
			developer: false,
			outcome: run.outcome,
			...keptWhy(run.why, interaction, [interaction.targetId]),
			actorId: interaction.user.id,
			actorTag: interaction.user.username,
			guildId: interaction.guildId,
			channelId: interaction.channelId,
			surface: "menu",
			name: interaction.commandName,
			options: [],
			summary: null,
			durationMs: run.durationMs ?? null,
		},
		"commands",
	);
}

function surfaceOf(interaction: ComponentInteraction): ActivitySurface {
	if (interaction.isModalSubmit()) return "form";
	return interaction.isButton() ? "button" : "select";
}

/** What was typed into a form or picked from a menu, and what the rest of the custom ID carries. */
function carriedBy(interaction: ComponentInteraction): string[] {
	// A page number or a slot says nothing about anybody, and is in too many messages by chance.
	const packed = parseCustomId(interaction.customId).args.filter((arg) => arg.length > 2);
	if (!interaction.isModalSubmit()) {
		return interaction.isAnySelectMenu() ? [...packed, ...interaction.values] : packed;
	}

	const typed = [...interaction.fields.fields.values()].flatMap((field) => {
		if ("values" in field) return [...field.values];
		return typeof field.value === "string" ? [field.value] : [];
	});
	return [...packed, ...typed];
}

/** A button, form or menu, named by its handler and action: never what the handler packed into the rest of its ID. */
export function recordComponentActivity(
	interaction: ComponentInteraction,
	run: Ending & { durationMs?: number },
): void {
	const { id, action } = parseCustomId(interaction.customId);
	activityRecorder.record(
		{
			at: new Date(),
			kind: "component",
			developer: false,
			outcome: run.outcome,
			...keptWhy(run.why, interaction, run.why === null ? [] : carriedBy(interaction)),
			actorId: interaction.user.id,
			actorTag: interaction.user.username,
			guildId: interaction.guildId,
			channelId: interaction.channelId,
			surface: surfaceOf(interaction),
			name: action === "" ? id : `${id} · ${action}`,
			options: [],
			summary: null,
			durationMs: run.durationMs ?? null,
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
