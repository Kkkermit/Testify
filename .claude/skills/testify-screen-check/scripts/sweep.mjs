#!/usr/bin/env node
// Walks dashboard screens in a real browser on fixture data, with no bot, database or Discord, and prints only what is
// wrong. Playwright is needed where Node can require it; it is deliberately not a dependency of this repository.
import { spawn, spawnSync } from "node:child_process";
import { mkdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const USAGE = `Usage: node .claude/skills/testify-screen-check/scripts/sweep.mjs [routes…] [--all] [--widths 320,390,1440]
                                                    [--dark] [--contrast] [--axe] [--longest] [--shots <dir>]
                                                    [--url <running>]

  sweep.mjs /guilds/:guildId/levelling /status    routes as declared or as visited; :params become fixture ids
  sweep.mjs --all --widths 390                    every route in dashboard/src/routes.tsx
  --all --widths 320,390,820,1440 --dark --contrast --axe   the guide's full sweep (docs/dashboard/guide.md §22)

  --dark       also in the dark theme          --axe      axe-core, contrast included, at 390 and 1440
  --contrast   once more at 1440 under prefers-contrast: more
  --longest    every server, channel, role and person's name in the answers at Discord's longest, with no spaces
  --shots      a full-page PNG per route, width and theme, in that folder
  --url        use a dashboard already running instead of starting dashboard:fixtures

Checks each load for: sideways scroll, not exactly one visible <h1>, skipped heading levels, controls with no
accessible name, targets under 24×24 that WCAG 2.5.8's spacing does not excuse, tables wider than their container,
script errors, failed requests to the page's own origin, and <html lang> outside the eight locales.
Prints "[width theme] route: problem" lines, then a count. Exits 0 when nothing was found, 1 otherwise.`;

const ROOT = fileURLToPath(new URL("../../../../", import.meta.url));
const LOCALES = ["en", "de", "es", "fr", "it", "ja", "nl", "ru"];
// The ids dashboard/src/test/fixtures answers for, so a route with :params opens a real fixture.
const FIXTURE_IDS = {
	guildId: "900000000000000001",
	channelId: "300000000000000001",
	roleId: "400000000000000002",
	userId: "100000000000000002",
	slug: "quick-start",
	articleId: "afk",
};
// Accessibility-tree roles that must carry a name.
const CONTROL_ROLES = new Set([
	"button",
	"link",
	"textbox",
	"searchbox",
	"combobox",
	"checkbox",
	"radio",
	"switch",
	"slider",
	"spinbutton",
	"tab",
	"menuitem",
]);

// ── Setting up ──────────────────────────────────────────────────────────────────────────────────────────────────────

function loadPlaywright() {
	for (const from of [import.meta.url, join(ROOT, "package.json")]) {
		try {
			return createRequire(from)("playwright");
		} catch {
			// Try the next place.
		}
	}
	console.error(
		"Playwright cannot be required here. Cloud sessions have it; elsewhere install it outside this repository.",
	);
	process.exit(2);
}

/** The routes asked for, or every declared one, with :params replaced by fixture ids. */
function routesToVisit(asked, all) {
	const declared = [
		...readFileSync(join(ROOT, "dashboard/src/routes.tsx"), "utf8").matchAll(/\{ path: "([^"]+)"/g),
	].map((m) => m[1]);
	return (all ? declared : asked).map((route) =>
		route.replace("/*", "").replace(/:(\w+)/g, (param, name) => FIXTURE_IDS[name] ?? param),
	);
}

/** Starts `npm run dashboard:fixtures`'s server and resolves with its address and a way to stop it. */
async function startFixtures() {
	// Its own process group, because tsx runs the server in a second process that killing the first would leave behind.
	const server = spawn(
		process.execPath,
		[join(ROOT, "node_modules/tsx/dist/cli.mjs"), "dashboard/fixtures/server.ts"],
		{
			cwd: ROOT,
			stdio: ["ignore", "pipe", "pipe"],
			detached: process.platform !== "win32",
		},
	);
	const stop = () => {
		if (server.exitCode !== null) return;
		try {
			if (process.platform === "win32") spawnSync("taskkill", ["/pid", String(server.pid), "/T", "/F"]);
			else process.kill(-server.pid, "SIGTERM");
		} catch {
			server.kill();
		}
	};
	const url = await new Promise((resolve, reject) => {
		let output = "";
		const timer = setTimeout(
			() => reject(new Error(`The fixtures server did not start:\n${output.slice(-600)}`)),
			90_000,
		);
		const read = (chunk) => {
			output += chunk.toString().replace(/\u001b\[[0-9;]*m/g, "");
			const found = /http:\/\/(?:localhost|127\.0\.0\.1):\d+/.exec(output)?.[0];
			if (found) {
				clearTimeout(timer);
				resolve(found);
			}
		};
		server.stdout.on("data", read);
		server.stderr.on("data", read);
		server.on("exit", (code) =>
			reject(new Error(`The fixtures server exited (${String(code)}):\n${output.slice(-600)}`)),
		);
	});
	return { url, stop };
}

// ── Hostile names ───────────────────────────────────────────────────────────────────────────────────────────────────

const SNOWFLAKE = /^\d{17,20}$/;
// Discord's longest of each, in its widest letter with nowhere to break: a server, channel or role name, then a person's.
const LONGEST_NAME = "W".repeat(100);
const LONGEST_PERSON = "w".repeat(32);
const PERSON_KEYS = new Set(["username", "tag", "displayName", "globalName", "nickname", "authorTag", "userTag"]);

/** An answer with every name in it at Discord's limit; a `name` beside a picture is a person's or the bot's. */
function longest(value) {
	if (Array.isArray(value)) return value.map(longest);
	if (value === null || typeof value !== "object") return value;
	const named = typeof value.id === "string" && SNOWFLAKE.test(value.id);
	const person = "avatarUrl" in value || "bannerUrl" in value;
	return Object.fromEntries(
		Object.entries(value).map(([key, inner]) => {
			if (typeof inner !== "string") return [key, longest(inner)];
			if (key === "name" && named) return [key, person ? LONGEST_PERSON : LONGEST_NAME];
			if (/(?:guild|server|channel|role)Name$/.test(key)) return [key, LONGEST_NAME];
			if (PERSON_KEYS.has(key) && !SNOWFLAKE.test(inner)) return [key, LONGEST_PERSON];
			return [key, inner];
		}),
	);
}

async function answerWithLongestNames(route) {
	if (route.request().method() !== "GET") return route.continue();
	const response = await route.fetch();
	if (!(response.headers()["content-type"] ?? "").includes("json")) return route.fulfill({ response });
	return route.fulfill({ response, json: longest(await response.json()) });
}

// ── Measuring one page ──────────────────────────────────────────────────────────────────────────────────────────────

/** Runs inside the page, so it can use nothing from this file. Returns the facts the checks below judge. */
function measurePage() {
	const visible = (el) => el.getClientRects().length > 0;
	const describe = (el) =>
		`${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ""}${el.getAttribute("aria-label") ? `[${el.getAttribute("aria-label")}]` : ""} "${(el.textContent ?? "").trim().slice(0, 30)}"`;

	const levels = [...document.querySelectorAll("h1,h2,h3,h4,h5,h6")].filter(visible).map((h) => Number(h.tagName[1]));

	// WCAG 2.5.8: a target is its clickable box (a checkbox's is its label). One under 24×24 still passes when a 24px
	// circle on its centre touches no other target and no other small target's circle. Hidden sr-only text, such as
	// the skip link, and inline links in a sentence are exempt.
	const boxOf = (el) => {
		const checkable = el.matches("input[type=checkbox], input[type=radio]");
		const label = checkable
			? (el.closest("label") ?? (el.id ? document.querySelector(`label[for="${CSS.escape(el.id)}"]`) : null))
			: null;
		return (label ?? el).getBoundingClientRect();
	};
	const targets = [
		...document.querySelectorAll("button, a[href], input:not([type=hidden]), select, textarea, [role=button]"),
	]
		.filter((el) => !(el.classList.contains("sr-only") && !el.matches(":focus")))
		.map((el) => ({ el, box: boxOf(el) }))
		.filter(
			({ el, box }) =>
				box.width >= 2 && box.height >= 2 && !(el.tagName === "A" && getComputedStyle(el).display === "inline"),
		);
	const centre = (box) => [box.left + box.width / 2, box.top + box.height / 2];
	const distance = ([x, y], box) =>
		Math.hypot(Math.max(box.left - x, 0, x - box.right), Math.max(box.top - y, 0, y - box.bottom));
	const small = targets.filter(({ box }) => box.width < 24 || box.height < 24);
	const crowded = small.filter((one) =>
		targets.some((other) => {
			if (other === one || other.el.contains(one.el) || one.el.contains(other.el)) return false;
			if (distance(centre(one.box), other.box) < 12) return true;
			const [x, y] = centre(other.box);
			return small.includes(other) && distance(centre(one.box), { left: x, right: x, top: y, bottom: y }) < 24;
		}),
	);

	return {
		width: document.documentElement.scrollWidth,
		h1: [...document.querySelectorAll("h1")].filter(visible).length,
		skippedLevels: levels.filter((level, i) => i > 0 && level > levels[i - 1] + 1).length,
		smallTargets: crowded.map(({ el }) => describe(el)),
		wideTables: [...document.querySelectorAll("table")].filter(
			(t) =>
				visible(t) &&
				t.offsetWidth > (t.parentElement?.clientWidth ?? Infinity) + 1 &&
				getComputedStyle(t.parentElement).overflowX === "visible",
		).length,
		lang: document.documentElement.lang,
	};
}

/** The page's facts, as problem sentences. */
function problemsIn(facts, viewport) {
	const problems = [];
	if (facts.width > viewport + 1) problems.push(`sideways scroll: ${String(facts.width)}px wide`);
	if (facts.h1 !== 1) problems.push(`${String(facts.h1)} visible <h1>`);
	if (facts.skippedLevels > 0) problems.push(`${String(facts.skippedLevels)} skipped heading levels`);
	if (facts.smallTargets.length > 0) {
		problems.push(
			`${String(facts.smallTargets.length)} targets under 24×24: ${facts.smallTargets.slice(0, 3).join(", ")}`,
		);
	}
	if (facts.wideTables > 0) problems.push(`${String(facts.wideTables)} tables wider than their container`);
	if (!LOCALES.includes(facts.lang.split("-")[0])) problems.push(`<html lang="${facts.lang}">`);
	return problems;
}

/** Controls the browser's own accessibility tree gives no name, by role. */
async function unnamedControls(context, page) {
	const cdp = await context.newCDPSession(page);
	const { nodes } = await cdp.send("Accessibility.getFullAXTree");
	await cdp.detach();
	const unnamed = nodes.filter(
		(node) => !node.ignored && CONTROL_ROLES.has(node.role?.value) && !String(node.name?.value ?? "").trim(),
	);
	if (unnamed.length === 0) return [];
	return [
		`${String(unnamed.length)} controls with no accessible name (${[...new Set(unnamed.map((node) => node.role.value))].join(", ")})`,
	];
}

async function axeViolations(page, axeSource) {
	await page.addScriptTag({ content: axeSource });
	const violations = await page.evaluate(async () =>
		(await window.axe.run(document)).violations.map((v) => `${v.id} ×${String(v.nodes.length)}`),
	);
	return violations.length === 0 ? [] : [`axe: ${violations.join(", ")}`];
}

// ── Main ────────────────────────────────────────────────────────────────────────────────────────────────────────────

const args = process.argv.slice(2);
const takeValue = (flag) => (args.includes(flag) ? args.splice(args.indexOf(flag), 2)[1] : undefined);
const takeFlag = (flag) => (args.includes(flag) ? (args.splice(args.indexOf(flag), 1), true) : false);
if (takeFlag("--help")) {
	console.log(USAGE);
	process.exit(0);
}
const widths = (takeValue("--widths") ?? "320,390,1440").split(",").map(Number);
const shots = takeValue("--shots");
const givenUrl = takeValue("--url");
const all = takeFlag("--all");
const themes = takeFlag("--dark") ? ["light", "dark"] : ["light"];
const withAxe = takeFlag("--axe");
const withContrast = takeFlag("--contrast");
const withLongest = takeFlag("--longest");

const routes = routesToVisit(args, all);
if (routes.length === 0) {
	console.log(USAGE);
	process.exit(2);
}

const playwright = loadPlaywright();
const fixtures = givenUrl === undefined ? await startFixtures() : { url: givenUrl, stop: () => undefined };
process.on("exit", fixtures.stop);
process.on("SIGINT", () => process.exit(130));

const browser = await playwright.chromium.launch();
const axeSource = withAxe ? readFileSync(join(ROOT, "node_modules/axe-core/axe.min.js"), "utf8") : undefined;
const passes = themes.flatMap((scheme) => widths.map((width) => ({ scheme, width, more: false })));
if (withContrast) passes.push({ scheme: "light", width: 1440, more: true });

let loads = 0;
let found = 0;
for (const { scheme, width, more } of passes) {
	const theme = more ? `${scheme} more-contrast` : scheme;
	const context = await browser.newContext({
		viewport: { width, height: 900 },
		colorScheme: scheme,
		reducedMotion: "reduce",
		...(more ? { contrast: "more" } : {}),
	});
	if (withLongest) await context.route(`${fixtures.url}/api/**`, answerWithLongestNames);
	const page = await context.newPage();
	const errors = [];
	page.on("pageerror", (error) => errors.push(error.message));
	// A blocked request to another host (Discord's image CDN in a sandbox) says nothing about the page; a failed
	// request to its own origin, such as an /api route no fixture answers, does.
	page.on("console", (message) => {
		if (message.type() === "error" && !message.text().startsWith("Failed to load resource"))
			errors.push(message.text());
	});
	page.on("response", (response) => {
		if (response.url().startsWith(fixtures.url) && response.status() >= 400) {
			errors.push(`${String(response.status())} ${new URL(response.url()).pathname}`);
		}
	});

	for (const route of routes) {
		errors.length = 0;
		loads += 1;
		const problems = [];
		try {
			await page.goto(new URL(route, fixtures.url).href, { waitUntil: "networkidle", timeout: 30_000 });
			await page.waitForTimeout(250);
			problems.push(...problemsIn(await page.evaluate(measurePage), width));
			problems.push(...(await unnamedControls(context, page)));
			if (axeSource && (width === 390 || width === 1440)) problems.push(...(await axeViolations(page, axeSource)));
		} catch (error) {
			problems.push(`could not be checked: ${String(error.message ?? error).split("\n")[0]}`);
		}
		if (errors.length > 0)
			problems.push(`script errors: ${[...new Set(errors)].slice(0, 2).join(" | ").slice(0, 200)}`);
		if (shots) {
			mkdirSync(shots, { recursive: true });
			await page.screenshot({
				path: join(shots, `${route.replace(/\W+/g, "_")}-${String(width)}-${theme.replace(" ", "-")}.png`),
				fullPage: true,
			});
		}
		found += problems.length;
		for (const problem of problems) console.log(`[${String(width)} ${theme}] ${route}: ${problem}`);
	}
	await context.close();
}

await browser.close();
fixtures.stop();
console.log(
	`${String(loads)} page loads over ${String(routes.length)} routes, ${String(found)} problems.${shots ? ` Screenshots in ${shots}.` : ""}`,
);
process.exit(found === 0 ? 0 : 1);
