import { mkdirSync, mkdtempSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative, resolve } from "node:path";
import {
	INSTANCE_DEFAULTS,
	InstanceError,
	instanceFile,
	type InstanceFile,
	instanceJsonSchema,
	readInstance,
} from "@config/instance";

const ROOT = resolve(__dirname, "../..");

function fileWith(contents: string): InstanceFile {
	const path = join(mkdtempSync(join(tmpdir(), "testify-config-")), "testify.config.json");
	writeFileSync(path, contents, "utf8");
	return { name: "testify.config.json", path, exists: true };
}

const json = (value: unknown): InstanceFile => fileWith(JSON.stringify(value));

function problemsIn(file: InstanceFile): string[] {
	try {
		readInstance(file);
		return [];
	} catch (error) {
		return error instanceof InstanceError ? error.problems.map((problem) => `${problem.key} ${problem.message}`) : [];
	}
}

describe("the instance config file", () => {
	it("is optional, and a copy without one keeps the original's links and prefix", () => {
		expect(readInstance({ name: "testify.config.json", path: "/nowhere", exists: false })).toEqual(INSTANCE_DEFAULTS);
	});

	it("keeps the defaults for whatever it leaves out, and tidies a repository address", () => {
		const config = readInstance(
			json({
				$schema: "./testify.config.schema.json",
				repository: "https://github.com/someone/fork.git/",
				supportServer: null,
				operator: { name: "Sam's Servers", contact: "privacy@example.com" },
				defaultPrefix: "!",
			}),
		);

		expect(config).toEqual({
			...INSTANCE_DEFAULTS,
			repository: "https://github.com/someone/fork",
			supportServer: null,
			operator: { name: "Sam's Servers", contact: "privacy@example.com" },
			defaultPrefix: "!",
		});
	});

	/** A typo in a key would otherwise do nothing, silently. */
	it("names every problem at once, unknown keys included, so one start fixes them all", () => {
		const problems = problemsIn(
			json({
				supportserver: "https://discord.gg/x",
				repository: "https://gitlab.com/someone/fork",
				operator: { name: "Sam", contact: "javascript:alert(1)" },
				defaultPrefix: "t ?",
				greetInviter: "yes",
			}),
		);

		expect(problems).toEqual(
			expect.arrayContaining([
				"supportserver is not a setting this bot has",
				expect.stringMatching(/^repository should be a GitHub repository/),
				expect.stringMatching(/^operator\.contact should be an email address or an https/),
				"defaultPrefix cannot contain a space",
				expect.stringMatching(/^greetInviter /),
			]),
		);
		expect(problems).toHaveLength(5);
	});

	/** The link is on a public page, so an address that is not https, or half a partner, has to stop the start. */
	it("takes a hosting partner only with a name and an https link, and shows none unless told to", () => {
		const hostingPartner = { name: "Example Host", url: "https://host.example/r/abc" };

		expect(INSTANCE_DEFAULTS.hostingPartner).toBeNull();
		expect(readInstance(json({ hostingPartner })).hostingPartner).toEqual(hostingPartner);
		expect(problemsIn(json({ hostingPartner: { ...hostingPartner, url: "http://host.example" } }))).toEqual([
			"hostingPartner.url should be an https:// link",
		]);
		expect(problemsIn(json({ hostingPartner: { url: hostingPartner.url } }))).toHaveLength(1);
	});

	/** Search engines are told these are the same bot as the website, so a copy must never claim the original's. */
	it("names no profiles of its own unless told to, and takes only https links", () => {
		const profiles = ["https://top.gg/bot/1", "https://discord.com/application-directory/1"];

		expect(INSTANCE_DEFAULTS.profiles).toEqual([]);
		expect(readInstance(json({ profiles })).profiles).toEqual(profiles);
		expect(problemsIn(json({ profiles: ["http://top.gg/bot/1", "javascript:alert(1)"] }))).toEqual([
			"profiles.0 should be an https:// link",
			"profiles.1 should be an https:// link",
		]);
	});

	it("says a file that is not JSON is not JSON, rather than failing somewhere later", () => {
		expect(problemsIn(fileWith("{ repository: oops }"))).toEqual([expect.stringMatching(/is not valid JSON/)]);
	});

	/** Notepad and PowerShell can start a file with an invisible byte order mark, which failed as invalid JSON. */
	it("reads a file that starts with a byte order mark", () => {
		expect(readInstance(fileWith('\uFEFF{ "defaultPrefix": "!" }')).defaultPrefix).toBe("!");
	});

	it("says what a value of the wrong kind should be, and names the file when the whole of it is wrong", () => {
		expect(problemsIn(json([]))).toEqual(["testify.config.json should be a group of settings in { }"]);
		expect(problemsIn(json({ operator: { name: "Sam" }, greetInviter: "yes", supportServer: 5 }))).toEqual([
			"supportServer should be an https:// link or null",
			"operator.contact is not set",
			"greetInviter should be true or false",
		]);
	});

	/** Mounting a file that does not exist makes Docker create a folder there, which must read as no file. */
	it("reads a folder in the file's place as no file", () => {
		const folder = mkdtempSync(join(tmpdir(), "testify-config-"));
		mkdirSync(join(folder, "testify.config.json"));
		const cwd = jest.spyOn(process, "cwd").mockReturnValue(folder);

		expect(instanceFile({ TESTIFY_CONFIG: undefined }).exists).toBe(false);
		cwd.mockRestore();
	});

	/** `npm run dev` and `npm start` read one file, so a development bot never runs with links nobody set. */
	it("is read beside .env whichever way the bot runs, and wherever Docker points", () => {
		expect([
			instanceFile({ TESTIFY_CONFIG: undefined }).path,
			instanceFile({ TESTIFY_CONFIG: "/srv/t.json" }).path,
		]).toEqual([resolve("testify.config.json"), resolve("/srv/t.json")]);
	});

	/** A host like Railway has nowhere to put a file, so the settings can be a variable's text instead, under the same rules. */
	it("reads TESTIFY_CONFIG_JSON instead of any file, and refuses in it what it refuses in a file", () => {
		const hostingPartner = { name: "Example Host", url: "https://host.example/r/abc" };
		const given = (text: string): InstanceFile =>
			instanceFile({ TESTIFY_CONFIG: "/srv/t.json", TESTIFY_CONFIG_JSON: text });

		expect(given("{}")).toMatchObject({ name: "TESTIFY_CONFIG_JSON", exists: true });
		expect(readInstance(given(JSON.stringify({ hostingPartner }))).hostingPartner).toEqual(hostingPartner);
		expect(problemsIn(given("{ oops"))).toEqual([expect.stringMatching(/^TESTIFY_CONFIG_JSON is not valid JSON/)]);
		expect(problemsIn(given(JSON.stringify({ hostingPartnr: hostingPartner })))).toEqual([
			"hostingPartnr is not a setting this bot has",
		]);
	});

	it("ships an example that changes nothing when copied as it is", () => {
		const example = { name: "example", path: join(ROOT, "testify.config.example.json"), exists: true };

		expect(readInstance(example)).toEqual(INSTANCE_DEFAULTS);
	});

	/** Railway and every other host that builds the Dockerfile ran with the defaults, because the file never left the build. */
	it("goes into the image when the repository carries one, and the image still builds when it does not", () => {
		const runtime = readFileSync(join(ROOT, "Dockerfile"), "utf8").split(/^FROM .* AS runtime$/m)[1] ?? "";

		expect(runtime).toMatch(/^COPY \S+ testify\.config\.jso\[n\] \.\/$/m);
		expect(readFileSync(join(ROOT, ".dockerignore"), "utf8")).not.toMatch(/testify\.config/);
	});

	/** The schema is what an editor checks the file against, so it has to follow the bot's own rules. */
	it("keeps testify.config.schema.json in step with the schema the bot reads with; npm run config:schema rewrites it", () => {
		expect(JSON.parse(readFileSync(join(ROOT, "testify.config.schema.json"), "utf8"))).toEqual(instanceJsonSchema());
	});
});

/** Every self-hosted copy linked its users to the original's support server, because the links were written in code. */
describe("what a host sets in the file", () => {
	function sources(directory: string): string[] {
		return readdirSync(directory).flatMap((name) => {
			const path = join(directory, name);
			if (statSync(path).isDirectory()) return sources(path);
			return /\.tsx?$/.test(name) ? [path] : [];
		});
	}

	const OWNED_BY_THE_CONFIG = join(ROOT, "src", "config", "instance.ts");

	it("is written nowhere else in the bot", () => {
		const written = sources(join(ROOT, "src"))
			.filter((path) => path !== OWNED_BY_THE_CONFIG)
			.filter((path) => {
				const text = readFileSync(path, "utf8");
				return /discord\.gg\/xcMVwAVjSD|github\.com\/Kkkermit\/Testify|\bDEFAULT_PREFIX\b/.test(text);
			})
			.map((path) => relative(ROOT, path));

		expect(written).toEqual([]);
	});
});
