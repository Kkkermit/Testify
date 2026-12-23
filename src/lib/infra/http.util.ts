import { type ZodType } from "zod";
import { LIMITS } from "@config/constants";
import { ServiceError } from "@core/errors";
import { recordOutcome } from "@lib/infra/serviceHealth.util";

/** Every outbound HTTP call goes through here: one timeout, one error type, schema validation at the boundary. */

interface RequestOptions {
	method?: string;
	headers?: Record<string, string>;
	body?: string;
	timeoutMs?: number;
	/** Query parameters appended to the URL, skipping undefined values. */
	query?: Record<string, string | number | boolean | undefined>;
	/** False for a call only the owners rely on, which the public status page has no business judging the bot by. */
	recorded?: boolean;
}

function withQuery(url: string, query: RequestOptions["query"]): string {
	if (!query) return url;
	const target = new URL(url);
	for (const [key, value] of Object.entries(query)) {
		if (value !== undefined) target.searchParams.set(key, String(value));
	}
	return target.toString();
}

/** The timeout covers reading the body too, so a service that stalls halfway through an answer cannot hang a command. */
export async function fetchRaw(service: string, url: string, options: RequestOptions = {}): Promise<Response> {
	const started = Date.now();
	const settle = (ok: boolean): void => {
		if (options.recorded !== false) recordOutcome(service, { ok, at: Date.now(), latencyMs: Date.now() - started });
	};

	try {
		const response = await fetch(withQuery(url, options.query), {
			method: options.method ?? "GET",
			...(options.headers !== undefined ? { headers: options.headers } : {}),
			...(options.body !== undefined ? { body: options.body } : {}),
			signal: AbortSignal.timeout(options.timeoutMs ?? LIMITS.externalApiTimeoutMs),
		});

		// A 4xx is an answer about the request, so the service still counts as up.
		settle(response.status < 500);

		if (!response.ok) {
			throw new ServiceError(service, new Error(`HTTP ${response.status} from ${url}`), response.status);
		}

		return response;
	} catch (error) {
		if (error instanceof ServiceError) throw error;
		settle(false);
		throw new ServiceError(service, error);
	}
}

export async function fetchJson<T>(
	service: string,
	url: string,
	schema: ZodType<T>,
	options: RequestOptions = {},
): Promise<T> {
	const response = await fetchRaw(service, url, options);

	let payload: unknown;
	try {
		payload = await response.json();
	} catch (error) {
		throw new ServiceError(service, error, response.status);
	}

	const parsed = schema.safeParse(payload);
	if (!parsed.success) {
		throw new ServiceError(service, new Error(`Unexpected response shape: ${parsed.error.message}`), response.status);
	}
	return parsed.data;
}
