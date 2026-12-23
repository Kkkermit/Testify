const queues = new Map<string, Promise<unknown>>();

/** Runs work that shares a key one at a time, in the order it was asked for. */
export async function inOrder<T>(key: string, work: () => Promise<T>): Promise<T> {
	const next = (queues.get(key) ?? Promise.resolve()).then(work, work);
	queues.set(key, next);
	try {
		return await next;
	} finally {
		if (queues.get(key) === next) queues.delete(key);
	}
}
