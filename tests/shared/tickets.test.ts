import { problemText } from "@lib/format/problemText.util";
import { TICKET_LIMITS, ticketBlocked, ticketPatch } from "@testify/shared";

const ID = "400000000000000001";

describe("ticketPatch", () => {
	/** An id that is not a snowflake must never reach a channel fetch as arbitrary text. */
	it("refuses an id that is not a snowflake", () => {
		expect(ticketPatch.safeParse({ categoryId: "not-an-id" }).success).toBe(false);
		expect(ticketPatch.safeParse({ staffRoleId: "12" }).success).toBe(false);
	});

	it("refuses an empty message and one past the limit", () => {
		expect(ticketPatch.safeParse({ description: "   " }).success).toBe(false);
		expect(ticketPatch.safeParse({ description: "x".repeat(TICKET_LIMITS.maxDescription + 1) }).success).toBe(false);
	});

	it("refuses a button label past the limit", () => {
		expect(ticketPatch.safeParse({ buttonLabel: "x".repeat(TICKET_LIMITS.maxButtonLabel + 1) }).success).toBe(false);
	});

	/** The message is posted into a public channel, so it takes the same strip as every free-text field. */
	it("refuses HTML but keeps Discord syntax", () => {
		expect(ticketPatch.safeParse({ description: "<b>hi</b>" }).success).toBe(false);
		expect(ticketPatch.safeParse({ description: "Ask <@&300000000000000003>" }).success).toBe(true);
	});

	/** A button label is one line on Discord, so a pasted newline is collapsed rather than refused. */
	it("flattens a button label onto one line", () => {
		expect(ticketPatch.parse({ buttonLabel: "Open\na ticket" }).buttonLabel).toBe("Open a ticket");
	});
});

describe("ticketBlocked", () => {
	const complete = {
		panelChannelId: ID,
		categoryId: "400000000000000005",
		transcriptChannelId: "400000000000000002",
		staffRoleId: "300000000000000003",
	};

	it("asks for each destination that is missing, by what it is for", () => {
		const asked = {
			panelChannelId: /where the panel is posted/i,
			categoryId: /category/i,
			transcriptChannelId: /transcripts/i,
			staffRoleId: /role/i,
		};

		const unasked = Object.entries(asked).filter(
			([field, expected]) => !expected.test(problemText(ticketBlocked({ ...complete, [field]: null })) ?? ""),
		);
		expect(unasked.map(([field]) => field)).toEqual([]);
	});
});
