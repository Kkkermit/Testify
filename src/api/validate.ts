import { type Context } from "hono";
import { type ZodType } from "zod";
import { type ApiIssue, badRequest } from "@api/errors";

/** Every value that reaches a handler goes through one of these; nothing reads `c.req.param()` or a raw body. */

function issuesOf(error: { issues: { path: PropertyKey[]; message: string }[] }): ApiIssue[] {
	return error.issues.map((issue) => ({ path: issue.path.map(String).join("."), message: issue.message }));
}

function validated<T>(schema: ZodType<T>, value: unknown, refusal: string): T {
	const result = schema.safeParse(value);
	if (result.success) return result.data;

	throw badRequest(refusal, issuesOf(result.error));
}

export function parseParams<T>(context: Context, schema: ZodType<T>): T {
	return validated(schema, context.req.param(), "That address is not valid. Go back and open the page again.");
}

export function parseQuery<T>(context: Context, schema: ZodType<T>): T {
	return validated(schema, context.req.query(), "That address is not valid. Clear the filters and try again.");
}

/** A body that is not JSON becomes the 400 it is, not a 500. */
export async function parseBody<T>(context: Context, schema: ZodType<T>): Promise<T> {
	let body: unknown;

	try {
		body = await context.req.json();
	} catch {
		throw badRequest("That request could not be read. Reload the page and try again.");
	}

	return validated(schema, body, "Some of those values are not valid. Check them and try again.");
}
