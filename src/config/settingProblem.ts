import { type z } from "zod";

const KINDS: Record<string, string> = {
	array: "a list in [ ]",
	boolean: "true or false",
	int: "a whole number",
	number: "a number",
	object: "a group of settings in { }",
	string: 'text in "quotes"',
};

/** Zod words its own messages for programmers, and these are read by somebody setting the bot up. */
export const settingProblem: z.core.$ZodErrorMap = (issue) => {
	if (issue.code === "invalid_type") {
		return issue.input === undefined ? "is not set" : `should be ${KINDS[issue.expected] ?? "something else"}`;
	}
	if (issue.code === "invalid_value") {
		return `should be ${new Intl.ListFormat("en-GB", { type: "disjunction" }).format(issue.values.map(String))}`;
	}
	if (issue.code === "too_small" && issue.origin === "number") return `should be ${String(issue.minimum)} or more`;
	if (issue.code === "too_big" && issue.origin === "number") return `should be ${String(issue.maximum)} or less`;
	if (issue.code === "invalid_format" && issue.format === "url") {
		return "should be a web address, starting with http:// or https://";
	}
	return undefined;
};
