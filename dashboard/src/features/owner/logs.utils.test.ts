import { readContext, runFrom, splitTag } from "@/features/owner/logs.utils";

describe("readContext", () => {
	/** A stack shown as one JSON string is unreadable, so each error is pulled out to be drawn line by line. */
	it("takes each error out of the context with its stack, its own fields and what caused it", () => {
		const { errors, fields, folded } = readContext({
			err: {
				name: "DiscordAPIError[50035]",
				message: "Invalid Form Body",
				stack: "DiscordAPIError[50035]: Invalid Form Body\n    at handleErrors",
				code: 50035,
				cause: { name: "Error", message: "Unknown message", stack: "Error: Unknown message\n    at clear" },
			},
			command: "clear",
			reference: "DXQV6Z",
		});

		expect(folded).toEqual({});
		expect(fields).toEqual([
			{ key: "command", text: "clear" },
			{ key: "reference", text: "DXQV6Z" },
		]);
		expect(errors).toEqual([
			{
				key: "err",
				stack: "DiscordAPIError[50035]: Invalid Form Body\n    at handleErrors",
				fields: { code: 50035 },
				cause: { key: "cause", stack: "Error: Unknown message\n    at clear", fields: {}, cause: null },
			},
		]);
	});

	it("reads an error the bot stored without a stack, and leaves a cause that is not one among the fields", () => {
		const [error] = readContext({ err: { name: "TypeError", message: "x is undefined", cause: "timeout" } }).errors;

		expect(error).toEqual({
			key: "err",
			stack: "TypeError: x is undefined",
			fields: { cause: "timeout" },
			cause: null,
		});
	});

	it("shows a short value whole, and keeps one too long for the list to be opened", () => {
		const { errors, fields, folded } = readContext({ ms: 900, list: [{ stack: "not an error" }], code: "a\nb" });

		expect(errors).toEqual([]);
		expect(fields.map(({ text }) => text)).toEqual(["900", '[{"stack":"not an error"}]', "a\nb…"]);
		expect(folded).toEqual({ code: "a\nb" });
	});
});

it("sets the tag a line opens with apart from its sentence, brackets and all", () => {
	expect(splitTag("[READY] Online")).toEqual({ tag: "[READY]", said: "Online" });
	expect(splitTag("no tag")).toEqual({ tag: null, said: "no tag" });
});

describe("runFrom", () => {
	/** The address is typed by anybody, and only an id the API would accept is ever sent to it. */
	it("keeps a run id and drops anything else", () => {
		expect(runFrom("1b2c3d4e-5f60-4718-8a9b-0c1d2e3f4a5b")).toBe("1b2c3d4e-5f60-4718-8a9b-0c1d2e3f4a5b");
		for (const raw of [null, "", "current", "../control", "1b2c3d4e-5f60-4718-8a9b-0c1d2e3f4a5b/x"]) {
			expect(runFrom(raw)).toBeNull();
		}
	});
});
