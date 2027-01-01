import { type TestifyClient } from "@core/client";
import { toError } from "@core/errors";
import { ErrorThrottle } from "@core/errorThrottle";
import { claimDueSchedule, settleSchedule } from "@database/repositories/scheduledMessageRepository";
import { recordAction } from "@lib/bot";
import { deliverSchedule, nextAfter, SCHEDULE_TIMING } from "@lib/scheduledMessages";

const throttle = new ErrorThrottle();

/** Each due post is claimed for a lease and moved on only once it is sent, so a restart mid-send posts it again. */
export async function postDueSchedules(client: TestifyClient, now: Date = new Date()): Promise<void> {
	for (let processed = 0; processed < SCHEDULE_TIMING.perRun; processed += 1) {
		const due = await claimDueSchedule(now, SCHEDULE_TIMING.leaseMs);
		if (due === null) return;

		const next = nextAfter(due.nextAt, due.repeat, now);
		const where = { guildId: due.guildId, channelId: due.channelId };

		if (now.getTime() - due.nextAt.getTime() > SCHEDULE_TIMING.lateByMs) {
			client.logger.info(where, "[SCHEDULED] A scheduled message was over an hour late, so that post was skipped.");
			await settleSchedule(due, next);
			continue;
		}

		try {
			const outcome = await deliverSchedule(client, due);
			if (outcome === "sent") recordAction(client, "schedule_post", due.guildId);
			if (outcome === "unreachable") {
				client.logger.info(
					where,
					"[SCHEDULED] A scheduled message could not be posted, because its channel is gone or the bot may not post there.",
				);
			}
			await settleSchedule(due, next);
		} catch (error) {
			// Left claimed, so it is tried again once the lease runs out, and skipped once it is an hour late.
			const repeats = throttle.repeats(due.id);
			if (repeats === null) continue;
			client.logger.warn(
				{ ...where, err: toError(error), ...repeats },
				"[SCHEDULED] A scheduled message could not be posted. It is tried again every couple of minutes, for an hour.",
			);
		}
	}
}
