import { type Client, type Guild } from "discord.js";
import { scrubSecrets } from "@core/logRing";
import { type Why } from "@core/why";
import { spelledOut, truncate, withoutMarks } from "@lib/format/format.util";
import { ACTIVITY_LIMITS, type ActivityReason } from "@testify/shared";

/** Why something was refused or failed, as it is kept: in plain words, and without what the person typed. */

const NOT_KEPT = "[not kept]";
/** Stands where something was taken out until the whole message is read, so its own words are never searched. */
const TAKEN = "\uE000";

/** What a message puts in quotes, bold or code, which is how it repeats something it was given. */
const QUOTED = /“([^”]+)”|"([^"]+)"|\*\*(.+?)\*\*|`([^`]+)`/g;
/** A word, or a number with its thousands separated as the bot writes one. */
const WORD = /\d{1,3}(?:,\d{3})+|[\p{L}\p{N}]+/gu;

/**
 * This many typed words in a row are taken out wherever they are. Fewer only inside quotes, bold or code, which is how a
 * message repeats them: taken out of a sentence the bot always says, the gap would tell which word was typed.
 */
const RUN = 5;
/** Long enough to have been cut out of something typed, rather than to be a word the message shares with it. */
const CUT = 8;

/** `0005,000` typed and `5,000` shown are one number. */
const plainWord = (word: string): string =>
	word
		.replaceAll(",", "")
		.replace(/^0+(?=\d+$)/, "")
		.toLowerCase();
const wordsOf = (text: string): string[] => (text.match(WORD) ?? []).map(plainWord);
const spaced = (words: readonly string[]): string => ` ${words.join(" ")} `;

function repeats(excerpt: string, typed: string): boolean {
	const whole = excerpt.toLowerCase();
	const cut = whole.replace(/…$/, "").trim();
	if (cut !== "" && (cut.length >= CUT || cut !== whole) && typed.toLowerCase().includes(cut)) return true;

	const words = wordsOf(excerpt);
	return words.length > 0 && spaced(wordsOf(typed)).includes(spaced(words));
}

/** `names` are taken out wherever they are. */
function withoutTyped(message: string, typed: readonly string[], names: readonly string[]): string {
	const given = [...typed, ...names];
	let text = message.replace(QUOTED, (whole, ...groups: (string | undefined)[]) => {
		const excerpt = groups.slice(0, 4).find((group) => group !== undefined) ?? "";
		return given.some((value) => repeats(excerpt, value)) ? TAKEN : whole;
	});
	// An emoji on its own has no words to look for.
	for (const value of given) if (wordsOf(value).length === 0) text = text.replaceAll(value, TAKEN);

	const words = [...text.matchAll(WORD)].map((match) => ({
		word: plainWord(match[0]),
		at: match.index,
		end: match.index + match[0].length,
	}));
	const taken = new Set<number>();
	for (const value of given) {
		const theirs = wordsOf(value);
		const length = names.includes(value) ? Math.min(RUN, theirs.length) : RUN;
		if (length === 0 || theirs.length < length) continue;

		const runs = new Set(theirs.slice(length - 1).map((_, at) => spaced(theirs.slice(at, at + length))));
		for (let at = 0; at + length <= words.length; at += 1) {
			if (!runs.has(spaced(words.slice(at, at + length).map(({ word }) => word)))) continue;
			for (let index = at; index < at + length; index += 1) taken.add(index);
		}
	}

	let kept = "";
	let from = 0;
	for (const [index, { at, end }] of words.entries()) {
		if (!taken.has(index)) continue;
		if (!taken.has(index - 1)) kept += `${text.slice(from, at)}${TAKEN}`;
		from = end;
	}
	return `${kept}${text.slice(from)}`.replaceAll(TAKEN, NOT_KEPT);
}

interface Place {
	client: Client;
	guild: Guild | null;
}

const SNOWFLAKE = /^\d{17,20}$/;

/** A message names a person, a role or a channel rather than giving the ID it came with. */
function namesOf(id: string, { client, guild }: Place): string[] {
	const user = client.users.cache.get(id);
	const names = [
		user?.username,
		user?.globalName,
		guild?.members.cache.get(id)?.nickname,
		guild?.roles.cache.get(id)?.name,
		guild?.channels.cache.get(id)?.name,
	];
	return names.filter((name) => typeof name === "string");
}

/** Names what a message mentions from what the bot holds now, and leaves out anything the person gave. */
function named(message: string, { client, guild }: Place, given: readonly string[]): string {
	return spelledOut(message, (kind, id) => {
		if (given.includes(id)) return TAKEN;
		if (kind === "channel") return `#${guild?.channels.cache.get(id)?.name ?? id}`;
		const name = kind === "role" ? guild?.roles.cache.get(id)?.name : client.users.cache.get(id)?.username;
		return `@${name ?? id}`;
	});
}

/** For the command log, which is written in English; the audit trail has the same facts in the reader's language. */
const IN_WORDS: Record<ActivityReason, string> = {
	owner_only: "Only the bot’s owners may run it.",
	paused: "The bot was paused.",
	blacklisted: "They are blacklisted.",
	off_everywhere: "It is switched off everywhere.",
	off_here: "It is switched off in that server.",
	feature_off: "Its feature is off on this host.",
	no_subcommand: "No subcommand was named.",
	music: "Music is off or needs a DJ role.",
	casino: "The casino or that game is closed.",
	guild_only: "It only works in a server.",
	nsfw_only: "It only works in an age-restricted channel.",
	you_lack: "They lacked a permission.",
	bot_lacks: "The bot lacked a permission.",
	cooldown: "It was still on cooldown.",
	not_yours: "The panel was somebody else’s.",
	service_down: "An outside service was down.",
	service_refused: "An outside service refused the request, or its answer changed.",
	database_down: "The database could not be reached.",
	storage_full: "The database is full.",
	setup: "A setting is missing or wrong.",
	interaction_closed: "Discord closed it before the bot answered.",
	unexpected: "Something went wrong in the bot.",
};

/** One line for a log post: what stopped it, then whatever that leaves out. Null when nothing did. */
export function whyInWords(reason: ActivityReason | null, detail: string | undefined): string | null {
	const words = [reason === null ? null : IN_WORDS[reason], detail].filter((part) => typeof part === "string");
	return words.length === 0 ? null : words.join(" ");
}

/** `typed` is what this person gave that is not kept. */
export function keptWhy(
	why: Why | null,
	place: Place,
	typed: readonly string[],
): { reason: ActivityReason | null; detail?: string; reference?: string } {
	if (why === null) return { reason: null };

	// Only a feature's own words repeat what somebody gave; a gate's detail is the bot's.
	const given = why.reason === null ? typed.map((value) => value.trim()).filter((value) => value !== "") : [];
	const ids = given.filter((value) => SNOWFLAKE.test(value));
	const names = [...ids, ...ids.flatMap((id) => namesOf(id, place))];
	// `1 000 000` is typed as three words and shown as one number.
	const numbers = given.filter((value) => /^[\d\s_,]+$/.test(value)).map((value) => value.replace(/\D/g, ""));
	const words = withoutTyped(named(why.detail ?? "", place, given), [...given, ...numbers], names);
	const plain = withoutMarks(words)
		.replace(/\\([^\p{L}\p{N}\s])/gu, "$1")
		.replace(/^-# /gm, "")
		.replace(/\s+/g, " ")
		.trim();
	const detail = truncate(scrubSecrets(plain), ACTIVITY_LIMITS.maxDetail);

	return {
		reason: why.reason,
		...(detail === "" ? {} : { detail }),
		...(why.reference === null ? {} : { reference: why.reference }),
	};
}
