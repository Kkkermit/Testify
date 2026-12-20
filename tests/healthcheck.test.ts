jest.mock("@config/env", () => ({
	loadEnv: jest.fn(() => {
		throw new Error("DISCORD_TOKEN is not set");
	}),
}));

/** An invalid `.env` ended the probe in an unhandled rejection and a stack trace in Docker's health log. */
it("answers unhealthy in one line when the environment does not load", async () => {
	const exit = jest.spyOn(process, "exit").mockImplementation(() => undefined as never);
	const write = jest.spyOn(process.stdout, "write").mockImplementation(() => true);

	await import("@root/healthcheck");
	await new Promise((resolve) => setImmediate(resolve));

	expect(write.mock.calls).toEqual([[expect.stringMatching(/^unhealthy: .+\n$/)]]);
	expect(exit).toHaveBeenCalledWith(1);
});
