import { randomBytes } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { writeSecretFile } from "./setupQuestions";
import { painter, stepLine } from "@core/terminal";

const paint = painter();

/** Generates `DASHBOARD_SESSION_SECRET`; `-- --write` puts it in .env, and `--dev` in .env.development. */

const KEY = "DASHBOARD_SESSION_SECRET";

export function generateSecret(): string {
	return randomBytes(32).toString("base64url");
}

export function withSecret(contents: string, secret: string): string {
	const line = `${KEY}=${secret}`;
	const pattern = new RegExp(`^${KEY}=.*$`, "m");

	if (pattern.test(contents)) return contents.replace(pattern, line);

	const separator = contents === "" || contents.endsWith("\n") ? "" : "\n";
	return `${contents}${separator}${line}\n`;
}

/** Puts a secret in an existing file, leaving it readable by its owner alone, and says whether one was replaced. */
export function writeSecretInto(target: string, secret: string): boolean {
	const before = readFileSync(target, "utf8");
	writeSecretFile(target, withSecret(before, secret));
	return new RegExp(`^${KEY}=.+$`, "m").test(before);
}

function main(): void {
	const secret = generateSecret();

	if (!process.argv.includes("--write")) {
		console.log(`\n  ${paint.bold(`${KEY}=${secret}`)}\n`);
		console.log(
			`  Copy that into your .env, or run ${paint.bold("npm run secret -- --write")} to have it put there.\n`,
		);
		return;
	}

	const dev = process.argv.includes("--dev");
	const filename = dev ? ".env.development" : ".env";
	const target = resolve(process.cwd(), filename);

	if (!existsSync(target)) {
		console.error(
			stepLine(
				"failed",
				"Secret",
				`there is no ${filename} yet — run npm run setup${dev ? " -- --dev" : ""} first`,
				undefined,
				paint,
			),
		);
		process.exitCode = 1;
		return;
	}

	const replaced = writeSecretInto(target, secret);

	console.log(stepLine("done", "Secret", `a new ${KEY} is in ${filename}`, undefined, paint));
	if (replaced) {
		console.log(
			stepLine("warning", "Signed out", "the old one is gone, so everybody signs in again", undefined, paint),
		);
	}
}

if (require.main === module) main();
