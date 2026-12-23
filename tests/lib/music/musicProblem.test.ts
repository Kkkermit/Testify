import { RETRIES_AFTER } from "@lib/music/music.constants";
import { aboutTheTrack, classifyProblem } from "@lib/music/musicProblem.util";

describe("classifyProblem", () => {
	/** Verbatim from a real log: this is the line that has to turn into advice somebody can act on. */
	it("reads YouTube's 403 as a refusal and names the fix", () => {
		const problem = classifyProblem("ERROR: unable to download video data: HTTP Error 403: Forbidden");

		expect(problem?.kind).toBe("forbidden");
		expect(problem?.advice).toContain("npm run music:setup");
	});
	/** Verbatim from production: YouTube's own reason, passed through, which surfaced as a crash with a stack. */
	it("reads YouTube asking for a reload as a refusal of the host's session", () => {
		const problem = classifyProblem("ERROR: [youtube] Vhvepsf5ynQ: The page needs to be reloaded.");

		expect(problem?.kind).toBe("session");
		expect(aboutTheTrack(problem)).toBe(false);
	});

	it("reads an unavailable, private or removed video as one nobody can have", () => {
		const messages = [
			"Video unavailable",
			"Private video",
			"This video has been removed by the uploader",
			"This video is not available",
			"The uploader has not made this video available in your country",
			"This video has been removed for violating YouTube's Terms of Service",
		];

		expect(
			messages.filter((message) => classifyProblem(`ERROR: [youtube] abc: ${message}`)?.kind !== "unavailable"),
		).toEqual([]);
	});

	/** It opens with the bot check's own words, so the host was told to update yt-dlp over somebody's film trailer. */
	it("does not read an age-restricted video as YouTube refusing the host", () => {
		const problem = classifyProblem(
			"ERROR: [youtube] abc: Sign in to confirm your age. This video may be inappropriate for some users.",
		);

		expect([problem?.kind, aboutTheTrack(problem)]).toEqual(["unavailable", true]);
	});

	/** Verbatim from production: a SoundCloud upload only offered encrypted, which nothing here will ever decrypt. */
	it("reads a DRM-protected track as one that can never play, not as a crash", () => {
		const problem = classifyProblem("ERROR: [soundcloud] 2398987035: This video is DRM protected");

		expect(problem?.kind).toBe("drm");
		expect(aboutTheTrack(problem)).toBe(true);
		expect(aboutTheTrack(classifyProblem("HTTP Error 403: Forbidden"))).toBe(false);
	});

	/** Verbatim from production: a disk the bot cannot write to fails every try alike, so it is named and not retried. */
	it("reads a download that could not be written as the host's disk, not the track", () => {
		const problem = classifyProblem("ERROR: unable to open for writing: [Errno 13] Permission denied: '--Frag18.part'");

		expect(problem?.kind).toBe("disk");
		expect(aboutTheTrack(problem)).toBe(false);
		expect(classifyProblem("ERROR: unable to write data: [Errno 28] No space left on device")?.kind).toBe("disk");
	});

	/** Anything unrecognised keeps the ordinary retries rather than being given up on early. */
	it("says nothing about a failure it does not recognise", () => {
		expect(classifyProblem("yt-dlp exited 1")).toBeNull();
	});
});

describe("RETRIES_AFTER", () => {
	/** A 403 is sometimes an address that expired between asking and downloading, so it earns exactly one. */
	it("gives a 403 one more go and the others none", () => {
		expect(RETRIES_AFTER).toEqual({ forbidden: 1, "bot-check": 0, session: 0, unavailable: 0, drm: 0, disk: 0 });
	});
});
