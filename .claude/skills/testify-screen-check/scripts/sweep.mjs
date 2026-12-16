#!/usr/bin/env node
// Walks dashboard screens in a real browser on fixture data and prints only what is wrong: sideways scroll, h1 count,
// skipped heading levels, controls with no accessible name, targets under 24×24, script errors and <html lang>.
// Starts `dashboard:fixtures` itself (no bot, database or Discord) unless --url points at one already running.
// Needs Playwright where Node can require it; it is deliberately not a dependency of this repository.
// Usage: node .claude/skills/testify-screen-check/scripts/sweep.mjs [routes...] [--all] [--widths 320,390,1440]
//          [--dark] [--contrast] [--axe] [--shots <dir>] [--url http://localhost:5174]
//   The guide's full sweep: --all --widths 320,390,820,1440 --dark --contrast --axe
//   sweep.mjs /guilds/:guildId/levelling /status      one or more routes; :params are filled with fixture ids
//   sweep.mjs --all --widths 390                      every route in dashboard/src/routes.tsx
import { spawn, spawnSync } from "node:child_process";
import { mkdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../../../../", import.meta.url));
const args = process.argv.slice(2);
const value = (flag) => (args.includes(flag) ? args.splice(args.indexOf(flag), 2)[1] : undefined);
const flag = (name) => (args.includes(name) ? (args.splice(args.indexOf(name), 1), true) : false);
const widths = (value("--widths") ?? "320,390,1440").split(",").map(Number);
const shots = value("--shots");
let url = value("--url");
const all = flag("--all");
const themes = flag("--dark") ? ["light", "dark"] : ["light"];
const axe = flag("--axe");
// Once more at 1440 under prefers-contrast: more, as the guide's sweep does.
const contrast = flag("--contrast");
const LOCALES = ["en", "de", "es", "fr", "it", "ja", "nl", "ru"];
// Ids the fixtures in dashboard/src/test answer for.
const PARAMS = {
	guildId: "900000000000000001",
	channelId: "300000000000000001",
	roleId: "400000000000000002",
	userId: "100000000000000002",
	slug: "quick-start",
	articleId: "afk",
};

let playwright;
try {
	playwright = createRequire(import.meta.url)("playwright");
} catch {
	try {
		playwright = createRequire(join(ROOT, "package.json"))("playwright");
	} catch {
		console.error("Playwright cannot be required here. Cloud sessions have it; elsewhere install it outside this repository.");
		process.exit(2);
	}
}

const declared = [...readFileSync(join(ROOT, "dashboard/src/routes.tsx"), "utf8").matchAll(/\{ path: "([^"]+)"/g)].map((m) => m[1]);
const routes = (all ? declared : args).map((route) => route.replace("/*", "").replace(/:(\w+)/g, (_m, name) => PARAMS[name] ?? `:${name}`));
if (routes.length === 0) {
	console.error("Name the routes to check, or pass --all.");
	process.exit(2);
}

let server;
if (url === undefined) {
	// Its own process group, because tsx runs the server in a second process that killing the first would leave behind.
	server = spawn(process.execPath, [join(ROOT, "node_modules/tsx/dist/cli.mjs"), "dashboard/fixtures/server.ts"], {
		cwd: ROOT,
		stdio: ["ignore", "pipe", "pipe"],
		detached: process.platform !== "win32",
	});
	url = await new Promise((resolve, reject) => {
		let seen = "";
		const timer = setTimeout(() => reject(new Error(`The fixtures server did not start:\n${seen.slice(-600)}`)), 90_000);
		const read = (chunk) => {
			seen += chunk.toString().replace(/\u001b\[[0-9;]*m/g, "");
			const found = /http:\/\/(?:localhost|127\.0\.0\.1):\d+/.exec(seen)?.[0];
			if (found) {
				clearTimeout(timer);
				resolve(found);
			}
		};
		server.stdout.on("data", read);
		server.stderr.on("data", read);
		server.on("exit", (code) => reject(new Error(`The fixtures server exited (${String(code)}):\n${seen.slice(-600)}`)));
	});
}
const stop = () => {
	if (server === undefined || server.exitCode !== null) return;
	try {
		if (process.platform === "win32") spawnSync("taskkill", ["/pid", String(server.pid), "/T", "/F"]);
		else process.kill(-server.pid, "SIGTERM");
	} catch {
		server.kill();
	}
};
process.on("exit", stop);
process.on("SIGINT", () => process.exit(130));

const browser = await playwright.chromium.launch();
const axeSource = axe ? readFileSync(join(ROOT, "node_modules/axe-core/axe.min.js"), "utf8") : undefined;
const ROLES = new Set(["button", "link", "textbox", "searchbox", "combobox", "checkbox", "radio", "switch", "slider", "spinbutton", "tab", "menuitem"]);
let loads = 0;
let found = 0;

const passes = themes.flatMap((theme) => widths.map((width) => ({ theme, width, more: false })));
if (contrast) passes.push({ theme: "light", width: 1440, more: true });
for (const { theme: scheme, width, more } of passes) {
	const theme = more ? `${scheme} more-contrast` : scheme;
	const context = await browser.newContext({
		viewport: { width, height: 900 },
		colorScheme: scheme,
		reducedMotion: "reduce",
		...(more ? { contrast: "more" } : {}),
	});
	const page = await context.newPage();
	const errors = [];
	page.on("pageerror", (error) => errors.push(error.message));
	// A blocked request to another host (Discord's CDN in a sandbox) says nothing about the page; a failed
	// request to the page's own origin, such as an /api route no fixture answers, does.
	page.on("console", (message) => {
		if (message.type() === "error" && !message.text().startsWith("Failed to load resource")) errors.push(message.text());
	});
	page.on("response", (response) => {
		if (response.url().startsWith(url) && response.status() >= 400) errors.push(`${String(response.status())} ${new URL(response.url()).pathname}`);
	});
	for (const route of routes) {
		errors.length = 0;
		loads += 1;
		const problems = [];
		try {
			await page.goto(new URL(route, url).href, { waitUntil: "networkidle", timeout: 30_000 });
			await page.waitForTimeout(250);
		} catch (error) {
			problems.push(`did not load: ${error.message.split("\n")[0]}`);
		}
		const facts = await page.evaluate(() => {
			const describe = (el) => `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ""}${el.getAttribute("aria-label") ? `[${el.getAttribute("aria-label")}]` : ""} "${(el.textContent ?? "").trim().slice(0, 30)}"`;
			const levels = [...document.querySelectorAll("h1,h2,h3,h4,h5,h6")].filter((h) => h.getClientRects().length > 0).map((h) => Number(h.tagName[1]));
			const skips = levels.filter((level, i) => i > 0 && level > levels[i - 1] + 1).length;
			// WCAG 2.5.8: a target is its clickable box (a checkbox's is its label), and one under 24×24 still passes
			// when a 24px circle on its centre touches no other target and no other small target's circle.
			const boxOf = (el) => {
				const label = el.matches("input[type=checkbox], input[type=radio]") ? (el.closest("label") ?? (el.id ? document.querySelector(`label[for="${CSS.escape(el.id)}"]`) : null)) : null;
				return (label ?? el).getBoundingClientRect();
			};
			const targets = [...document.querySelectorAll("button, a[href], input:not([type=hidden]), select, textarea, [role=button]")]
				.filter((el) => !(el.classList.contains("sr-only") && !el.matches(":focus")))
				.map((el) => ({ el, box: boxOf(el) }))
				.filter(({ el, box }) => box.width >= 2 && box.height >= 2 && !(el.tagName === "A" && getComputedStyle(el).display === "inline"));
			const centre = (box) => [box.left + box.width / 2, box.top + box.height / 2];
			const reach = (point, box) => Math.hypot(Math.max(box.left - point[0], 0, point[0] - box.right), Math.max(box.top - point[1], 0, point[1] - box.bottom));
			const under = targets.filter(({ box }) => box.width < 24 || box.height < 24);
			const small = under
				.filter((one) => {
					const c = centre(one.box);
					return targets.some((other) => {
						if (other === one || other.el.contains(one.el) || one.el.contains(other.el)) return false;
						if (reach(c, other.box) < 12) return true;
						return under.includes(other) && Math.hypot(c[0] - centre(other.box)[0], c[1] - centre(other.box)[1]) < 24;
					});
				})
				.map(({ el }) => describe(el));
			const tables = [...document.querySelectorAll("table")].filter((t) => t.getClientRects().length > 0 && t.offsetWidth > (t.parentElement?.clientWidth ?? Infinity) + 1 && getComputedStyle(t.parentElement).overflowX === "visible").length;
			return {
				scroll: document.documentElement.scrollWidth,
				h1: [...document.querySelectorAll("h1")].filter((h) => h.getClientRects().length > 0).length,
				skips,
				small,
				tables,
				lang: document.documentElement.lang,
				title: document.title,
			};
		}).catch(() => undefined);
		if (facts === undefined) {
			console.log(`[${String(width)} ${theme}] ${route}: the checks could not run on this page`);
			found += 1;
			continue;
		}
		if (facts.scroll > width + 1) problems.push(`sideways scroll: ${String(facts.scroll)}px wide`);
		if (facts.h1 !== 1) problems.push(`${String(facts.h1)} visible <h1>`);
		if (facts.skips) problems.push(`${String(facts.skips)} skipped heading levels`);
		if (facts.small.length) problems.push(`${String(facts.small.length)} targets under 24×24: ${facts.small.slice(0, 3).join(", ")}`);
		if (facts.tables) problems.push(`${String(facts.tables)} tables wider than their container`);
		if (!LOCALES.includes(facts.lang.split("-")[0])) problems.push(`<html lang="${facts.lang}">`);
		const cdp = await context.newCDPSession(page);
		const { nodes } = await cdp.send("Accessibility.getFullAXTree");
		const unnamed = nodes.filter((n) => !n.ignored && ROLES.has(n.role?.value) && !String(n.name?.value ?? "").trim());
		if (unnamed.length) problems.push(`${String(unnamed.length)} controls with no accessible name (${[...new Set(unnamed.map((n) => n.role.value))].join(", ")})`);
		await cdp.detach();
		if (axeSource && (width === 390 || width === 1440)) {
			await page.addScriptTag({ content: axeSource });
			const violations = await page.evaluate(async () => (await window.axe.run(document)).violations.map((v) => `${v.id} ×${String(v.nodes.length)}`));
			if (violations.length) problems.push(`axe: ${violations.join(", ")}`);
		}
		if (errors.length) problems.push(`script errors: ${[...new Set(errors)].slice(0, 2).join(" | ").slice(0, 200)}`);
		if (shots) {
			mkdirSync(shots, { recursive: true });
			await page.screenshot({ path: join(shots, `${route.replace(/\W+/g, "_")}-${String(width)}-${theme}.png`), fullPage: true });
		}
		found += problems.length;
		for (const problem of problems) console.log(`[${String(width)} ${theme}] ${route}: ${problem}`);
	}
	await context.close();
}

await browser.close();
stop();
console.log(`${String(loads)} page loads over ${String(routes.length)} routes, ${String(found)} problems.${shots ? ` Screenshots in ${shots}.` : ""}`);
process.exit(found === 0 ? 0 : 1);
