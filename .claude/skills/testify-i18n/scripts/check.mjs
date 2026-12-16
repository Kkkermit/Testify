#!/usr/bin/env node
// Lists every translation problem the locale tests would fail on, in one pass and with the English to translate from:
// the dashboard's dictionaries and the command menus'. Faster than the suites, and it prints the text, not just the key.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const USAGE = `Usage: node .claude/skills/testify-i18n/scripts/check.mjs [--lang de] [--all]

  Dashboard (dashboard/src/i18n/locales): keys missing or stale against en.json, {{placeholders}} that differ, and
  plural forms a language needs (Russian _few and _many, Spanish, French and Italian _many).
  Command menus (assets/locales/commands): keys missing or stale against en.json, text past Discord's 100 characters
  (32 for a right-click action's name), and code spans changed from the English.

Shows 25 rows per problem unless --all. Exits 0 when every dictionary matches English, 1 otherwise.
The rules mirror dashboard/src/i18n/locales.test.ts and tests/core/commandLocales.test.ts; change them together.`;

const ROOT = fileURLToPath(new URL("../../../../", import.meta.url));
const TRANSLATIONS = ["de", "es", "fr", "it", "ja", "nl", "ru"];
const ROWS_SHOWN = 25;
const PLURAL = /_(?:zero|one|two|few|many|other)$/;

const load = (path) => JSON.parse(readFileSync(join(ROOT, path), "utf8"));
const excerpt = (text) => JSON.stringify(text.length > 90 ? `${text.slice(0, 87)}…` : text);

/** Nested dictionary → [["nav.roles", "Roles"], …]. */
const flatten = (node, prefix = "") =>
	Object.entries(node).flatMap(([key, value]) => {
		const path = prefix ? `${prefix}.${key}` : key;
		return typeof value === "string" ? [[path, value]] : flatten(value, path);
	});

/** The placeholder names in a message, as a set: one used twice in one language and once in another is fine. */
const placeholders = (text) =>
	[...new Set([...text.matchAll(/\{\{\s*(\w+)[^}]*\}\}/g)].map((m) => m[1]))].sort().join(",");

/** Code spans such as `all`, which are typed as written and must not be translated. */
const codeSpans = (text) => (text.match(/`[^`]+`/g) ?? []).sort().join(" ");

/** Problems in one dashboard dictionary; English is checked for its own plural forms only. */
function dashboardProblems(lang, english) {
	const entries = flatten(load(`dashboard/src/i18n/locales/${lang}.json`));
	const messages = new Set(entries.map(([key]) => key.replace(PLURAL, "")));
	// A plural is one message; its English is the _other form.
	const englishMessages = new Map(
		[...english].map(([key, text]) => [key.replace(PLURAL, ""), english.get(key.replace(PLURAL, "_other")) ?? text]),
	);

	const formsSpelled = new Map();
	for (const [key] of entries) {
		const form = PLURAL.exec(key)?.[0].slice(1);
		const message = key.replace(PLURAL, "");
		if (form) formsSpelled.set(message, (formsSpelled.get(message) ?? new Set()).add(form));
	}
	const formsNeeded = new Intl.PluralRules(lang).resolvedOptions().pluralCategories;
	const plurals = [...formsSpelled].flatMap(([message, have]) =>
		formsNeeded.filter((form) => !have.has(form)).map((form) => `${message}_${form}`),
	);
	if (lang === "en") return [["plural forms the language needs", plurals]];

	const sourceOf = (key) => english.get(key.replace(PLURAL, "_other")) ?? english.get(key);
	return [
		[
			"missing",
			[...englishMessages].filter(([key]) => !messages.has(key)).map(([key, text]) => `${key}  ${excerpt(text)}`),
		],
		["stale (English has no such key)", [...messages].filter((key) => !englishMessages.has(key))],
		[
			"placeholders differ from English",
			entries
				.filter(([key, text]) => sourceOf(key) !== undefined && placeholders(sourceOf(key)) !== placeholders(text))
				.map(([key, text]) => `${key}  ${excerpt(text)}`),
		],
		["plural forms the language needs", plurals],
	];
}

/** Problems in one command-menu dictionary. */
function commandProblems(lang, english) {
	const translated = load(`assets/locales/commands/${lang}.json`);
	const limit = (key) => (key.startsWith("menu: ") ? 32 : 100);
	return [
		[
			"missing",
			Object.keys(english)
				.filter((key) => !(key in translated))
				.map((key) => `${key}  ${excerpt(english[key])}`),
		],
		["stale", Object.keys(translated).filter((key) => !(key in english))],
		[
			"too long for Discord",
			Object.entries(translated)
				.filter(([key, text]) => text.length > limit(key))
				.map(([key, text]) => `${key} (${String(text.length)})`),
		],
		[
			"code spans differ from English",
			Object.entries(translated)
				.filter(([key, text]) => key in english && codeSpans(text) !== codeSpans(english[key]))
				.map(([key, text]) => `${key}  ${excerpt(text)}`),
		],
	];
}

// ── Main ────────────────────────────────────────────────────────────────────────────────────────────────────────────

const args = process.argv.slice(2);
if (args.includes("--help")) {
	console.log(USAGE);
	process.exit(0);
}
const only = args.includes("--lang") ? args[args.indexOf("--lang") + 1] : undefined;
const languages = TRANSLATIONS.filter((lang) => only === undefined || lang === only);
const showAll = args.includes("--all");

const dashboardEnglish = new Map(flatten(load("dashboard/src/i18n/locales/en.json")));
const commandEnglish = load("assets/locales/commands/en.json");
const sections = [
	...["en", ...languages].flatMap((lang) =>
		dashboardProblems(lang, dashboardEnglish).map(([what, rows]) => [`dashboard ${lang}: ${what}`, rows]),
	),
	...languages.flatMap((lang) =>
		commandProblems(lang, commandEnglish).map(([what, rows]) => [`commands ${lang}: ${what}`, rows]),
	),
];

let problems = 0;
for (const [title, rows] of sections.filter(([, rows]) => rows.length > 0)) {
	problems += rows.length;
	console.log(`${title} (${String(rows.length)})`);
	for (const row of showAll ? rows : rows.slice(0, ROWS_SHOWN)) console.log(`  ${row}`);
	if (!showAll && rows.length > ROWS_SHOWN)
		console.log(`  … ${String(rows.length - ROWS_SHOWN)} more; --all lists every one`);
}
console.log(
	problems === 0 ? `Every dictionary matches English${only ? ` (${only})` : ""}.` : `${String(problems)} problems.`,
);
process.exit(problems === 0 ? 0 : 1);
