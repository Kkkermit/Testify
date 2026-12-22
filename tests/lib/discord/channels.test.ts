import { type Channel, type GuildTextBasedChannel, PermissionFlagsBits, PermissionsBitField } from "discord.js";
import { UserFacingError } from "@core/errors";
import { ageRestricted, canPostNow, missingToPost, requirePostable } from "@lib/discord/channels.util";

function channelWhere(granted: bigint[], { thread = false } = {}): GuildTextBasedChannel {
	return {
		isThread: () => thread,
		isTextBased: () => true,
		guild: { members: { me: { id: "bot" } } },
		permissionsFor: () => new PermissionsBitField(granted),
		toString: () => "<#500000000000000005>",
	} as unknown as GuildTextBasedChannel;
}

describe("missingToPost", () => {
	/** `isSendable()` only asks the channel's type, so a channel the bot cannot see passed it and Discord answered 50001. */
	it("names View Channel for a channel the bot cannot see", () => {
		expect(missingToPost(channelWhere([]))).toEqual(["ViewChannel", "SendMessages"]);
	});

	/** Discord asks Send Messages in Threads of a thread, and a thread that only had Send Messages was refused. */
	it("asks a thread for Send Messages in Threads instead of Send Messages", () => {
		const thread = channelWhere([PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages], { thread: true });

		expect(missingToPost(thread)).toEqual(["SendMessagesInThreads"]);
	});

	it("adds what the post itself needs, and nothing for an administrator", () => {
		const canPost = channelWhere([PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages]);

		expect(missingToPost(canPost, [PermissionFlagsBits.EmbedLinks])).toEqual(["EmbedLinks"]);
		expect(missingToPost(channelWhere([PermissionFlagsBits.Administrator]), [PermissionFlagsBits.EmbedLinks])).toEqual(
			[],
		);
	});
});

describe("canPostNow", () => {
	const { ViewChannel, SendMessages, EmbedLinks, Administrator } = PermissionFlagsBits;

	function channelFor(granted: bigint[] | null, timedOut = false): Channel {
		return {
			isDMBased: () => false,
			isThread: () => false,
			guild: { members: { me: { id: "bot", isCommunicationDisabled: () => timedOut } } },
			permissionsFor: () => (granted === null ? null : new PermissionsBitField(granted)),
		} as unknown as Channel;
	}

	it("asks for what the post needs", () => {
		expect(canPostNow(channelFor([ViewChannel]))).toBe(false);
		expect(canPostNow(channelFor([ViewChannel, SendMessages]))).toBe(true);
		expect(canPostNow(channelFor([ViewChannel, SendMessages]), [EmbedLinks])).toBe(false);
	});

	/** discord.js reports a timed-out bot's permissions as if it could still post, and Discord answers 50013. */
	it("knows a bot in a timeout cannot post, unless it is an administrator", () => {
		expect(canPostNow(channelFor([ViewChannel, SendMessages], true))).toBe(false);
		expect(canPostNow(channelFor([Administrator], true))).toBe(true);
	});

	/** A thread answers null while its parent is not cached, and staying quiet there would be a guess. */
	it("leaves it to Discord where the permissions are not known, and in a direct message", () => {
		expect(canPostNow(channelFor(null))).toBe(true);
		expect(canPostNow({ isDMBased: () => true } as unknown as Channel)).toBe(true);
	});
});

describe("requirePostable", () => {
	it("refuses in the reader's language, naming the channel and each permission missing", () => {
		const viewOnly = channelWhere([PermissionFlagsBits.ViewChannel]);

		expect(() => {
			requirePostable(viewOnly, "de", [PermissionFlagsBits.EmbedLinks]);
		}).toThrow(
			new UserFacingError(
				"In <#500000000000000005> fehlen mir diese Berechtigungen: `Nachrichten senden` und `Links einbetten`",
			),
		);
	});
});

describe("ageRestricted", () => {
	const channel = (nsfw: boolean) => ({ nsfw, isThread: () => false }) as never;
	const thread = (parentNsfw: boolean | null) =>
		({ isThread: () => true, parent: parentNsfw === null ? null : channel(parentNsfw) }) as never;

	/** A thread has no flag of its own, so one in an age-restricted channel read as safe for every board and command. */
	it("judges a thread by the channel it is in", () => {
		expect([channel(true), channel(false), thread(true), thread(false), thread(null), null].map(ageRestricted)).toEqual(
			[true, false, true, false, false, false],
		);
	});
});
