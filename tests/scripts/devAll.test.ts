import { type ChildProcess } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { BOT_WATCH, lineLabeller, stopTree, syncedFolderRead } from "../../scripts/devAll";

/** How a child's output is prefixed; the Windows interrupt behaviour itself needs a Windows terminal. */

describe("labelling a child's output", () => {
	/** A chunk can end partway through a line, and a label in the middle of a sentence is worse than none. */
	it("labels each line once, however the chunks split it", () => {
		const label = lineLabeller("web");
		const written = ["ready in ", "300 ms\n", "one\n\ntwo\n", "", "par", "tial"].map(label);

		expect(written).toEqual(["[web] ready in ", "300 ms\n", "[web] one\n[web] \n[web] two\n", "", "[web] par", "tial"]);
	});
});

describe("stopping a child", () => {
	function fake(overrides: Partial<ChildProcess> = {}): ChildProcess {
		return { pid: 1234, exitCode: null, signalCode: null, kill: jest.fn(), ...overrides } as unknown as ChildProcess;
	}

	/** Signalling a pid that has been reused by the operating system would kill somebody else's process. */
	it("does nothing for a child that already exited, was killed by a signal or never started", () => {
		const children = [fake({ exitCode: 0 }), fake({ signalCode: "SIGTERM" }), fake({ pid: undefined })];
		for (const child of children) stopTree(child);

		expect(children.map((child) => jest.mocked(child.kill).mock.calls.length)).toEqual([0, 0, 0]);
	});

	/** The whole process group is signalled, since the real work runs in a grandchild. */
	it("signals the whole process group, and falls back to the child when there is none", () => {
		// Pinned, because on Windows the real branch runs `taskkill` against pid 1234, whatever that is there.
		const platform = Object.getOwnPropertyDescriptor(process, "platform") ?? { value: process.platform };
		Object.defineProperty(process, "platform", { ...platform, value: "linux" });
		const killSpy = jest.spyOn(process, "kill").mockImplementation(() => {
			throw new Error("ESRCH");
		});
		const child = fake();

		try {
			stopTree(child);
		} finally {
			Object.defineProperty(process, "platform", platform);
		}

		expect(killSpy).toHaveBeenCalledWith(-1234, "SIGTERM");
		expect(child.kill).toHaveBeenCalledWith("SIGTERM");
		killSpy.mockRestore();
	});
});

describe("watching the bot", () => {
	/**
	 * The dev bot read shared's build: a branch switch under a running dev:all crashed it on an export the build lacked,
	 * and rebuilding it at start restarted the bot a second in, because macOS reported the write.
	 */
	it("runs shared from its source, the same way in npm run dev and dev:all", () => {
		const read = (path: string): unknown => JSON.parse(readFileSync(resolve(__dirname, "../..", path), "utf8"));
		const { scripts } = read("package.json") as { scripts: Record<string, string> };
		const { exports } = read("shared/package.json") as { exports: Record<string, Record<string, string>> };

		expect(BOT_WATCH).toContain("--conditions=development");
		expect(exports["."]?.["development"]).toBe("./src/index.ts");
		expect(scripts["dev"]).toContain(`tsx ${BOT_WATCH.join(" ")}`);
	});

	/** `npm run docs:commands` crashed on an old build of shared, naming nothing that pointed at it. */
	it("runs every other script on shared's source too", () => {
		const { scripts } = JSON.parse(readFileSync(resolve(__dirname, "../../package.json"), "utf8")) as {
			scripts: Record<string, string>;
		};
		const typescript = Object.entries(scripts).filter(([, command]) => /\btsx\b/.test(command));

		expect(typescript.length).toBeGreaterThan(10);
		expect(typescript.filter(([, command]) => !command.includes("--conditions=development"))).toEqual([]);
	});

	/** A project on an iCloud-synced Desktop crashed on every restart with nothing to say why. */
	it("recognises the read macOS cancels in a synced folder, and nothing else", () => {
		const cancelled = "Error: ECANCELED: operation canceled, read\n    at Object.readFileSync (node:fs:440:20)";

		expect([syncedFolderRead(cancelled), syncedFolderRead("Error: ENOENT: no such file or directory")]).toEqual([
			true,
			false,
		]);
	});
});
