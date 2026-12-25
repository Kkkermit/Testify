import { type Guild, type PermissionResolvable } from "discord.js";
import { UserFacingError } from "@core/errors";
import { canPostIn } from "@lib/discord/channels.util";

interface PostingPlace {
	enabled: boolean;
	channelId: string | null;
}

/**
 * Where a feature that posts in one channel does so after a change: off with nowhere to post, and a channel checked as
 * it is chosen. `nowhere` answers somebody turning it on before picking one.
 */
export function nextPlace(
	guild: Guild,
	current: PostingPlace,
	patch: { enabled?: boolean | undefined; channelId?: string | null | undefined },
	nowhere: string,
	also: readonly PermissionResolvable[] = [],
): PostingPlace {
	const channelId = patch.channelId === undefined ? current.channelId : patch.channelId;

	if (patch.enabled === true && channelId === null) throw new UserFacingError(nowhere);
	if (typeof patch.channelId === "string" && !canPostIn(guild, patch.channelId, also)) {
		throw new UserFacingError(
			`I cannot post in that channel. Pick one I can send messages ${also.length === 0 ? "to" : "and embed links in"}.`,
		);
	}
	return { enabled: channelId !== null && (patch.enabled ?? current.enabled), channelId };
}
