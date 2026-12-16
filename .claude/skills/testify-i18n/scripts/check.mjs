#!/usr/bin/env node
// Every translation problem the locale tests would fail on, in one pass and with the English to translate from:
// the dashboard's dictionaries (missing, stale, placeholders, plural forms) and the command menus' (missing, stale,
// Discord's length limits, code spans). Faster than running the suites, and it prints the text, not just the key.
// Usage: node .claude/skills/testify-i18n/scripts/check.mjs [--lang de] [--all]
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../../../../", import.meta.url));
const args = process.argv.slice(2);
const only = args.includes("--lang") ? args[args.indexOf("--lang") + 1] : undefined;
const all = args.includes("--all");
const LANGUAGES = ["de", "es", "fr", "it", "ja", "nl", "ru"].filter((lang) => !only || lang === only);
const load = (path) => JSON.parse(readFileSync(join(ROOT, path), "utf8"));
let problems = 0;
const report = (title, rows) => {
	if (rows.length === 0) return;
	problems += rows.length;
	console.log(`${title} (${String(rows.length)})`);
	for (const row of all ? rows : rows.slice(0, 25)) console.log(`  ${row}`);
	if (!all && rows.length > 25) console.log(`  … ${String(rows.length - 25)} more; --all lists every one`);
};
const short = (text) => JSON.stringify(text.length > 90 ? `${text.slice(0, 87)}…` : text);

// The dashboard: nested keys, i18next plurals, {{placeholders}}.
const PLURAL = /_(?:zero|one|two|few|many|other)$/;
const flat = (node, prefix = "") =>
	Object.entries(node).flatMap(([key, value]) =>
		typeof value === "string" ? [[prefix ? `${prefix}.${key}` : key, value]] : flat(value, prefix ? `${prefix}.${key}` : key),
	);
// A set, as the test compares it: a name used twice in one language and once in another is fine.
const names = (text) => [...new Set([...text.matchAll(/\{\{\s*(\w+)[^}]*\}\}/g)].map((m) => m[1]))].sort().join(",");
const english = new Map(flat(load("dashboard/src/i18n/locales/en.json")));
const englishMessages = new Map([...english].map(([key, text]) => [key.replace(PLURAL, ""), english.get(key.replace(PLURAL, "_other")) ?? text]));

for (const lang of ["en", ...LANGUAGES]) {
	const entries = flat(load(`dashboard/src/i18n/locales/${lang}.json`));
	const messages = new Set(entries.map(([key]) => key.replace(PLURAL, "")));
	const forms = new Intl.PluralRules(lang).resolvedOptions().pluralCategories;
	const spelled = new Map();
	for (const [key] of entries) {
		const form = PLURAL.exec(key)?.[0].slice(1);
		if (form) spelled.set(key.replace(PLURAL, ""), (spelled.get(key.replace(PLURAL, "")) ?? new Set()).add(form));
	}
	const label = `dashboard ${lang}`;
	if (lang !== "en") {
		report(`${label}: missing`, [...englishMessages].filter(([key]) => !messages.has(key)).map(([key, text]) => `${key}  ${short(text)}`));
		report(`${label}: stale (English has no such key)`, [...messages].filter((key) => !englishMessages.has(key)));
		report(
			`${label}: placeholders differ from English`,
			entries
				.filter(([key, text]) => {
					const source = english.get(key.replace(PLURAL, "_other")) ?? english.get(key);
					return source !== undefined && names(source) !== names(text);
				})
				.map(([key, text]) => `${key}  ${short(text)}`),
		);
	}
	report(
		`${label}: plural forms the language needs`,
		[...spelled].flatMap(([message, have]) => forms.filter((form) => !have.has(form)).map((form) => `${message}_${form}`)),
	);
}

// The command menus: flat keys, Discord's limits, code spans typed as written.
const commands = load("assets/locales/commands/en.json");
const spans = (text) => (text.match(/`[^`]+`/g) ?? []).sort().join(" ");
for (const lang of LANGUAGES) {
	const translated = load(`assets/locales/commands/${lang}.json`);
	const label = `commands ${lang}`;
	report(`${label}: missing`, Object.keys(commands).filter((key) => !(key in translated)).map((key) => `${key}  ${short(commands[key])}`));
	report(`${label}: stale`, Object.keys(translated).filter((key) => !(key in commands)));
	report(
		`${label}: too long for Discord`,
		Object.entries(translated)
			.filter(([key, text]) => text.length > (key.startsWith("menu: ") ? 32 : 100))
			.map(([key, text]) => `${key} (${String(text.length)})`),
	);
	report(
		`${label}: code spans differ from English`,
		Object.entries(translated)
			.filter(([key, text]) => key in commands && spans(text) !== spans(commands[key]))
			.map(([key, text]) => `${key}  ${short(text)}`),
	);
}

console.log(problems === 0 ? `Every dictionary matches English${only ? ` (${only})` : ""}.` : `${String(problems)} problems.`);
process.exit(problems === 0 ? 0 : 1);
