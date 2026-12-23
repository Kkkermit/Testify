import { randomBytes } from "node:crypto";
import { accessSync, constants, existsSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import prompts from "prompts";
import {
	type AnalyticsChoice,
	analyticsLines,
	collectorFields,
	dashboardFields,
	type Field,
	fields,
	instanceFields,
	instanceFileText,
	newAuditKey,
	OPERATOR_CONTACT,
	writeSecretFile,
} from "./setupQuestions";
import { box, painter } from "@core/terminal";

/** Asks for the settings the bot needs and writes `.env`, or `.env.development` with `--dev`. */

const paint = painter();

const CONFIG_FILE = "testify.config.json";

function print(lines: string[]): void {
	process.stdout.write(`${lines.join("\n")}\n`);
}

function fail(title: string, lines: string[]): void {
	process.stderr.write(`\n${box(title, lines, "error", paint).join("\n")}\n\n`);
	process.exitCode = 1;
}

/** Ctrl+C at any question. Every answer is asked for before the first file is written, so nothing is left half done. */
const stop = {
	onCancel: () => {
		print(["", `  ${paint.dim("Stopped. Nothing was written.")}`]);
		process.exit(1);
	},
};

/** One line, because a prompt redrawn over several lines leaves copies of itself behind in some terminals. */
function question(field: Field): string {
	const optional = field.required ? "" : paint.dim(" (optional)");
	const hint = field.hint === undefined ? "" : paint.dim(` · ${field.hint}`);
	return `${paint.bold(field.message)}${optional}${hint}`;
}

async function ask(list: Field[]): Promise<Record<string, string>> {
	const answers = await prompts(
		list.map((field) => ({
			type: "text" as const,
			name: field.key,
			message: question(field),
			...(field.initial === undefined || field.initial === "" ? {} : { initial: field.initial }),
			validate: (raw: string) => {
				const value = raw.trim();
				if (value === "") return field.required ? "This one is required." : true;
				return field.check?.(value) ?? true;
			},
		})),
		stop,
	);

	return Object.fromEntries(list.map((field) => [field.key, String(answers[field.key] ?? "").trim()]));
}

/** Asks before replacing a file that is there already. */
async function mayWrite(filename: string): Promise<boolean> {
	if (!existsSync(resolve(process.cwd(), filename))) return true;

	const { overwrite } = await prompts(
		{ type: "confirm", name: "overwrite", message: `${filename} already exists. Replace it?`, initial: false },
		stop,
	);
	return overwrite === true;
}

function canWrite(filename: string): boolean {
	const path = resolve(process.cwd(), filename);
	try {
		accessSync(existsSync(path) ? path : dirname(path), constants.W_OK);
		return true;
	} catch {
		return false;
	}
}

async function main(): Promise<void> {
	const isDev = process.argv.includes("--dev");
	const filename = isDev ? ".env.development" : ".env";
	const target = resolve(process.cwd(), filename);

	print([
		"",
		...box(
			`Setting up ${filename}`,
			[
				isDev
					? "For a development bot. Use a second application, not the one people invite."
					: "For the bot people invite. For a test bot, run npm run setup -- --dev.",
				"",
				`Everything asked here can be changed later by editing ${filename}.`,
				`Press ${paint.bold("Ctrl+C")} at any point to stop without writing anything.`,
			],
			"info",
			paint,
		).map((line) => `  ${line}`),
		"",
	]);

	if (![filename, CONFIG_FILE].every(canWrite)) {
		fail("This folder cannot be written to", [
			`Nothing can be saved in ${process.cwd()}.`,
			"Check who owns it and that it is not read-only, then run this again.",
		]);
		return;
	}

	if (!(await mayWrite(filename))) {
		print([`  ${paint.dim(`Left your ${filename} alone.`)}`]);
		return;
	}

	const questions = fields(isDev);
	const answers = await ask(questions);

	const { wantsDashboard } = await prompts(
		{
			type: "confirm",
			name: "wantsDashboard",
			message: `${paint.bold("Set up the web dashboard as well?")}${paint.dim(" (needs an OAuth2 client secret)")}`,
			initial: false,
		},
		stop,
	);

	const extra = wantsDashboard === true ? dashboardFields(isDev) : [];
	const dashboard = extra.length > 0 ? await ask(extra) : {};

	const { analytics, identify } = (await prompts(
		[
			{
				type: "select",
				name: "analytics",
				message: `${paint.bold("Analytics for the owner console?")}${paint.dim(" (Shardlens — which commands run, how they end)")}`,
				choices: [
					{ title: "Off", value: "off" },
					{ title: "Inside the bot", description: "Kept in its MongoDB, nothing else to run", value: "inBot" },
					{
						title: "A collector I run",
						description: "Its address and keys, from npx shardlens init",
						value: "collector",
					},
				],
				initial: 0,
			},
			{
				type: (previous: AnalyticsChoice) => (previous === "inBot" ? "confirm" : null),
				name: "identify",
				message: `${paint.bold("Show who ran each command?")}${paint.dim(" (only the bot's owners see it)")}`,
				initial: true,
			},
		],
		stop,
	)) as { analytics: AnalyticsChoice; identify?: boolean };
	const collector = analytics === "collector" ? await ask(collectorFields()) : {};
	const auditKey = identify === true ? newAuditKey() : null;

	const lines = questions.map((field) => `${field.key}=${answers[field.key] ?? ""}`);

	if (wantsDashboard === true) {
		lines.push(
			"",
			"DASHBOARD_ENABLED=true",
			...extra.map((field) => `${field.key}=${dashboard[field.key] ?? ""}`),
			`DASHBOARD_SESSION_SECRET=${randomBytes(32).toString("base64url")}`,
		);
	}

	lines.push(...analyticsLines(analytics, collector, auditKey));

	const next = isDev
		? [`${paint.cyan("➜")} ${paint.bold(wantsDashboard === true ? "npm run dev:all" : "npm run dev")}`]
		: [`${paint.cyan("➜")} ${paint.bold("npm run build")}`, `${paint.cyan("➜")} ${paint.bold("npm start")}`];

	const steps = [`Wrote ${paint.bold(filename)}. Start the bot with:`, "", ...next.map((line) => `  ${line}`)];

	if (wantsDashboard === true) {
		const callback = `${dashboard.DASHBOARD_BASE_URL ?? ""}/api/auth/callback`;
		steps.push("", "One more step in the Developer Portal, under OAuth2 → Redirects:", `  ${paint.bold(callback)}`);
	}

	if (analytics === "inBot") {
		steps.push("", "Analytics run inside the bot, in collections starting shardlens_ in its own MongoDB.");
		if (auditKey !== null)
			steps.push(`Keep a copy of ${paint.bold("SHARDLENS_AUDIT_KEY")}: the names are unreadable without it.`);
	}

	const config = await makeItYours();
	if (config !== null) steps.push("", `Your links and settings are in ${paint.bold(CONFIG_FILE)}.`);

	writeSecretFile(target, `${lines.join("\n")}\n`);
	if (config !== null) writeFileSync(resolve(process.cwd(), CONFIG_FILE), config, "utf8");

	print(["", ...box("Done", steps, "success", paint).map((line) => `  ${line}`), ""]);
}

/**
 * What `testify.config.json` should hold, or null to leave it alone. Separate from `.env`, because none of it is secret
 * and a fork may want to commit it.
 */
async function makeItYours(): Promise<string | null> {
	const { wanted } = await prompts(
		{
			type: "confirm",
			name: "wanted",
			message: `${paint.bold("Make it your own?")}${paint.dim(` (who runs it, your links, the prefix — written to ${CONFIG_FILE})`)}`,
			initial: false,
		},
		stop,
	);
	if (wanted !== true || !(await mayWrite(CONFIG_FILE))) return null;

	const answers = await ask(instanceFields());
	const contact = (answers["operator.name"] ?? "") === "" ? {} : await ask([OPERATOR_CONTACT]);
	return instanceFileText({ ...answers, ...contact });
}

let finished = false;

main()
	.catch((error: unknown) => {
		fail("The settings could not be saved", [String(error)]);
	})
	.finally(() => {
		finished = true;
	});

// Input that ends before the last answer leaves Node with nothing to wait for, and it would exit as if all had gone well.
process.once("beforeExit", () => {
	if (finished) return;
	const suffix = process.argv.includes("--dev") ? ".development" : "";
	fail("There is nobody here to answer", [
		"Nothing was written. Run this in a terminal window, or copy",
		`${paint.bold(`.env${suffix}.example`)} to ${paint.bold(`.env${suffix}`)} and fill it in by hand.`,
	]);
});
