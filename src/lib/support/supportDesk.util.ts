import { HOUR_MS, MINUTE_MS } from "@config/constants";
import { secretValues } from "@config/env";
import { instanceConfig } from "@config/instance";
import { botName } from "@core/brand";
import { type TestifyClient } from "@core/client";
import { toError } from "@core/errors";
import { type Logger } from "@core/logger";
import { LENS_EVENTS, recordEvent } from "@lib/bot/shardlens.util";
import { type SupportContext, type SupportEntry, type SupportPicker } from "@lib/support/support.types";
import { commandEntries, fillPlaceholders, linkEntries, loadArticles } from "@lib/support/supportArticles.util";
import { findLeak } from "@lib/support/supportGuard.util";
import { createClaudePicker } from "@lib/support/supportModel.util";
import {
	BOT_FEATURES,
	isConfident,
	isRelated,
	partIsOff,
	isSuggested,
	nameWords,
	type SearchHit,
	type SupportArticle,
	type SupportArticleLink,
	type SupportCatalogueEntry,
	SUPPORT_LIMITS,
	type SupportReply,
	SupportSearch,
	type SupportWay,
} from "@testify/shared";

/** Answers a question with a vetted article or with nothing, and checks every answer for secrets on the way out. */

const MODEL_CALLS_PER_HOUR = 120;
const CACHE_MS = 10 * MINUTE_MS;
const CACHE_SIZE = 500;
const SUGGESTIONS = 10;
const HOLDS_A_SECRET =
	"[SUPPORT] A help article was held back, because it seems to hold a secret. Take it out of the article, then restart the bot.";

/** A fixed hour, so a flood of questions costs the owner at most this many model calls before search takes over. */
export class HourlyBudget {
	#windowStart = 0;
	#used = 0;

	constructor(
		readonly limit: number,
		readonly windowMs = HOUR_MS,
	) {}

	take(now: number): boolean {
		if (now - this.#windowStart >= this.windowMs) {
			this.#windowStart = now;
			this.#used = 0;
		}
		if (this.#used >= this.limit) return false;

		this.#used += 1;
		return true;
	}
}

interface DeskOptions {
	entries: readonly SupportEntry[];
	picker: SupportPicker | null;
	secrets: readonly string[];
	logger: Logger;
	ignore?: readonly string[];
	modelCallsPerHour?: number;
	now?: () => number;
}

type ChosenBy = Exclude<SupportWay, "picked">;

export class SupportDesk {
	readonly #entries: Map<string, SupportEntry>;
	readonly #search: SupportSearch<SupportEntry>;
	readonly #picker: SupportPicker | null;
	readonly #secrets: readonly string[];
	readonly #logger: Logger;
	readonly #budget: HourlyBudget;
	readonly #now: () => number;
	/** Keyed by the question, holding only which article was chosen and how; nothing here names who asked. */
	readonly #cache = new Map<string, { at: number; id: string | null; by: ChosenBy }>();
	#catalogue: { key: string; entries: readonly SupportCatalogueEntry[] } | null = null;
	#modelFailing = false;
	readonly #withheld = new Set<string>();

	constructor(options: DeskOptions) {
		this.#entries = new Map(options.entries.map((entry) => [entry.id, entry]));
		this.#search = new SupportSearch(options.entries, { ignore: options.ignore ?? [] });
		this.#picker = options.picker;
		this.#secrets = options.secrets;
		this.#logger = options.logger;
		this.#budget = new HourlyBudget(options.modelCallsPerHour ?? MODEL_CALLS_PER_HOUR);
		this.#now = options.now ?? Date.now;
	}

	async answer(question: string, context: SupportContext): Promise<{ reply: SupportReply; by: ChosenBy }> {
		const hits = this.#search.search(question);
		const { chosen, by } = await this.#choose(question, hits);

		return {
			reply: {
				answer: chosen === null ? null : this.#render(chosen, context),
				related: this.#related(chosen, hits, context),
			},
			by,
		};
	}

	article(id: string, context: SupportContext): SupportArticle | null {
		const entry = this.#entries.get(id);
		return entry === undefined ? null : this.#render(entry, context);
	}

	/** Opening an article offers the ones it links to first, then whatever its own title finds. */
	relatedTo(id: string, context: SupportContext): SupportArticleLink[] {
		const entry = this.#entries.get(id);
		return entry === undefined ? [] : this.#related(entry, this.#search.search(entry.title), context);
	}

	/** What to offer while somebody is still typing; with nothing typed yet, the articles most people start from. */
	suggest(partial: string, context: SupportContext, limit = SUGGESTIONS): SupportArticleLink[] {
		const entries =
			partial.trim() === ""
				? [...this.#entries.values()].filter((entry) => entry.featured)
				: this.#search
						.search(partial, { partial: true })
						.filter(isSuggested)
						.map((hit) => hit.entry);

		return entries.flatMap((entry) => this.#link(entry, context)).slice(0, limit);
	}

	/** Everything but the bodies, which is what the dashboard's typeahead searches in the browser. */
	catalogue(context: SupportContext): readonly SupportCatalogueEntry[] {
		const key = JSON.stringify([context.bot, context.prefix, context.repository]);
		if (this.#catalogue?.key !== key) this.#catalogue = { key, entries: this.#buildCatalogue(context) };
		return this.#catalogue.entries;
	}

	#buildCatalogue(context: SupportContext): SupportCatalogueEntry[] {
		return [...this.#entries.values()].flatMap((entry) => {
			const [link] = this.#link(entry, context);
			if (link === undefined) return [];

			const keywords = [...entry.keywords];
			const questions = entry.questions.map((question) => fillPlaceholders(question, context));
			if (findLeak([...keywords, ...questions].join("\n"), this.#secrets) !== null) return [];

			return [{ ...link, kind: entry.kind, featured: entry.featured, keywords, questions }];
		});
	}

	async #choose(
		question: string,
		hits: SearchHit<SupportEntry>[],
	): Promise<{ chosen: SupportEntry | null; by: ChosenBy }> {
		const now = this.#now();
		const key = question.toLowerCase().replace(/\s+/g, " ").trim();
		const cached = this.#cache.get(key);
		if (cached !== undefined && now - cached.at < CACHE_MS) {
			return { chosen: cached.id === null ? null : (this.#entries.get(cached.id) ?? null), by: cached.by };
		}

		let chosen: SupportEntry | null | undefined;
		let by: ChosenBy = "model";
		if (this.#picker !== null && this.#budget.take(now)) {
			try {
				const pick = await this.#picker.pick(question);
				chosen = pick.kind === "none" ? null : this.#entries.get(pick.id);
				this.#modelFailing = false;
			} catch (error) {
				// The question itself is never logged: it is somebody's words, and the log is shown in the owner console.
				this.#logger[this.#modelFailing ? "debug" : "warn"](
					{ err: toError(error) },
					"[SUPPORT] The model could not pick an article, so search answered.",
				);
				this.#modelFailing = true;
			}
		}

		// Undefined, not null: the model saying nothing fits is an answer, and search must not overrule it.
		if (chosen === undefined) {
			const [top] = hits;
			chosen = isConfident(top) ? top.entry : null;
			by = "search";
		}

		if (this.#cache.size >= CACHE_SIZE) this.#cache.delete(this.#cache.keys().next().value ?? "");
		this.#cache.set(key, { at: now, id: chosen?.id ?? null, by });

		return { chosen, by };
	}

	#related(
		chosen: SupportEntry | null,
		hits: SearchHit<SupportEntry>[],
		context: SupportContext,
	): SupportArticleLink[] {
		const linked = (chosen?.links ?? []).flatMap((id) => {
			const entry = this.#entries.get(id);
			return entry === undefined ? [] : [entry];
		});
		const found = hits.filter((hit) => isRelated(hit)).map((hit) => hit.entry);
		const seen = new Set(chosen === null ? [] : [chosen.id]);

		return [...linked, ...found]
			.filter((entry) => {
				if (seen.has(entry.id)) return false;
				seen.add(entry.id);
				return true;
			})
			.flatMap((entry) => this.#link(entry, context))
			.slice(0, SUPPORT_LIMITS.related);
	}

	#render(entry: SupportEntry, context: SupportContext): SupportArticle | null {
		const article = {
			id: entry.id,
			title: fillPlaceholders(entry.title, context),
			topic: entry.topic,
			body: fillPlaceholders(entry.body, context),
		};

		const leak = findLeak(`${article.title}\n${article.body}`, this.#secrets);
		if (leak === null) return article;

		if (!this.#withheld.has(entry.id)) {
			this.#withheld.add(entry.id);
			this.#logger.warn({ article: entry.id, rule: leak }, HOLDS_A_SECRET);
		}
		return null;
	}

	#link(entry: SupportEntry, context: SupportContext): SupportArticleLink[] {
		const article = this.#render(entry, context);
		return article === null ? [] : [{ id: article.id, title: article.title, topic: article.topic }];
	}
}

/** Every entry the desk may answer with, minus any that could leak before a single question is asked. */
function buildEntries(client: TestifyClient, secrets: readonly string[]): SupportEntry[] {
	const off = client.featuresOff;
	// A command shared by several features goes only when each of its subcommands is off, so it has no single owner.
	const commandOff = (name: string): boolean =>
		!client.commands.has(name) &&
		[...off].some((feature) => BOT_FEATURES[feature].commands.some((part) => part.split(" ")[0] === name));
	const articlesOff = new Set<string>();
	const articles = loadArticles().flatMap((result) => {
		if (result.ok) {
			const { entry, commands } = result.article;
			if (!partIsOff(off, "articles", entry.id) && !(commands.length > 0 && commands.every(commandOff))) {
				return [result.article];
			}
			articlesOff.add(entry.id);
			return [];
		}

		client.logger.warn(
			{ file: result.file, reason: result.reason },
			"[SUPPORT] A help article was skipped. Correct the details at the top of its file, then restart the bot.",
		);
		return [];
	});

	const { entries, problems } = linkEntries(articles, commandEntries(client.commands.values()));
	// A link to a switched-off feature's article or command is left out without a warning, because it is meant.
	const switchedOff = (target: string): boolean =>
		target.startsWith("command-") ? commandOff(target.slice("command-".length)) : articlesOff.has(target);
	for (const problem of problems.filter((candidate) => !switchedOff(candidate.missing))) {
		client.logger.warn(
			problem,
			"[SUPPORT] A help article links to an article or a command that does not exist. Correct the details at the top of its file.",
		);
	}

	return entries.filter((entry) => {
		const leak = findLeak(
			[
				entry.title,
				...entry.keywords,
				...entry.questions,
				fillPlaceholders(entry.body, { bot: "", prefix: "", repository: "" }),
			].join("\n"),
			secrets,
		);
		if (leak !== null) {
			client.logger.warn({ article: entry.id, rule: leak }, HOLDS_A_SECRET);
		}
		return leak === null;
	});
}

export function supportContext(prefix: string): SupportContext {
	return { bot: botName(), prefix, repository: instanceConfig().repository };
}

let desk: SupportDesk | null = null;

/** Built on first use, after login, so the bot's own name is known; the articles and commands never change at runtime. */
export function supportDesk(client: TestifyClient): SupportDesk {
	if (desk !== null) return desk;

	const secrets = secretValues(client.env);
	const entries = buildEntries(client, secrets);
	const bot = botName();
	const apiKey = client.env.SUPPORT_AI_API_KEY;

	desk = new SupportDesk({
		entries,
		picker:
			apiKey === undefined ? null : createClaudePicker({ apiKey, model: client.env.SUPPORT_AI_MODEL, entries, bot }),
		secrets,
		logger: client.logger,
		ignore: nameWords(bot),
	});

	return desk;
}

/** Counts an answer by how it was chosen and which article; never the question. */
export function countAnswer(
	client: TestifyClient,
	surface: "discord" | "dashboard",
	reply: SupportReply,
	by: SupportWay,
	guildId?: string | null,
): void {
	if (reply.answer === null) recordEvent(client, LENS_EVENTS.supportRefused, { surface, by }, guildId);
	else recordEvent(client, LENS_EVENTS.supportAnswered, { surface, by, article: reply.answer.id }, guildId);
}

export function resetSupportDesk(): void {
	desk = null;
}
