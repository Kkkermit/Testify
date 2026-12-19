import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";

const ROOT = resolve(__dirname, "..", "..");

const read = (file: string): string => readFileSync(join(ROOT, file), "utf8");

/** Docker's own rules: the last pattern that matches a path or a folder above it decides, and `!` lets one back in. */
function ignoredBy(dockerignore: string): (path: string) => boolean {
	const rules = dockerignore
		.split(/\r?\n/)
		.map((line) => line.trim())
		.filter((line) => line !== "" && !line.startsWith("#"))
		.map((line) => {
			const keep = line.startsWith("!");
			const pattern = (keep ? line.slice(1) : line).replace(/^\/+|\/+$/g, "");
			const source = pattern
				.split("/")
				.map((part) =>
					part === "**"
						? "(?:.*)"
						: part
								.replace(/[.+^${}()|[\]\\]/g, "\\$&")
								.replace(/\*/g, "[^/]*")
								.replace(/\?/g, "[^/]"),
				)
				.join("/")
				.replace(/\(\?:\.\*\)\//g, "(?:.*/)?");
			return { keep, match: new RegExp(`^${source}(?:/.*)?$`) };
		});

	return (path) => rules.reduce((ignored, rule) => (rule.match.test(path) ? !rule.keep : ignored), false);
}

describe("the Docker build", () => {
	/** The build copies whole folders, so a `.env` beside the dashboard or the bot reached a layer and Vite's bundle. */
	it("leaves every .env out of the build context at any depth, and keeps only the template the website reads", () => {
		const ignored = ignoredBy(read(".dockerignore"));

		const secrets = [".env", ".env.production", "dashboard/.env", "dashboard/.env.local", "src/.env", "shared/.env"];
		expect(secrets.filter((path) => !ignored(path))).toEqual([]);
		expect(ignored(".env.example")).toBe(false);
		expect(ignored(".git/config")).toBe(true);
		expect(ignored("node_modules/zod/package.json")).toBe(true);
	});

	/** A process running as root inside the container owns everything a hole in the bot can reach. */
	it("runs the bot as an unprivileged user, and checks its health", () => {
		const runtime = read("Dockerfile").split(/^FROM .* AS runtime$/m)[1] ?? "";

		expect(runtime).toMatch(/^USER node$/m);
		expect(runtime.indexOf("USER node")).toBeLessThan(runtime.indexOf("CMD "));
		expect(runtime).toMatch(/^HEALTHCHECK /m);
	});

	/** The binary runs in every music server, so one that differs from what its release published fails the build. */
	it("checks yt-dlp against its release's SHA-256, and leaves the tools that fetched it out of the image", () => {
		const dockerfile = read("Dockerfile");
		const fetch = dockerfile.split(/^FROM .* AS ytdlp$/m)[1]?.split(/^FROM /m)[0] ?? "";
		const runtime = dockerfile.split(/^FROM .* AS runtime$/m)[1] ?? "";

		expect(fetch).toContain('"${release}/SHA2-256SUMS"');
		expect(fetch).toMatch(/\| sha256sum --check --strict -/);
		expect(fetch.indexOf("sha256sum --check")).toBeLessThan(fetch.indexOf("install -m 0755"));
		expect(runtime).toMatch(/^COPY --from=ytdlp /m);
		expect(runtime).not.toMatch(/\bcurl\b|\bwget\b/);
	});

	/** An optional peer of the dashboard's i18next drags TypeScript into a production install. */
	it("installs no TypeScript compiler in the runtime image", () => {
		const runtime = read("Dockerfile").split(/^FROM .* AS runtime$/m)[1] ?? "";
		const install = /^RUN npm ci --omit=dev[\s\S]*?(?=\n\n)/m.exec(runtime)?.[0] ?? "";

		expect(install).toContain("rm -rf node_modules/typescript");
	});

	/** An `ARG` or `ENV` is kept in the image's history, where anybody who pulls it can read it. */
	it("bakes no secret into an image layer", () => {
		const declared = [...read("Dockerfile").matchAll(/^(?:ARG|ENV)\s+(\w+)/gm)].map((match) => match[1] ?? "");

		expect(declared.filter((name) => /token|secret|password|key|uri/i.test(name))).toEqual([]);
	});
});
