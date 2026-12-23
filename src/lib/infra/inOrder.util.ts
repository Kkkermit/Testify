const queues = new Map<string, Promise<unknown>>();

export async function inOrder<T>(key: string, work: () => Promise<T>): Promise<T> {
	const next = (queues.get(key) ?? Promise.resolve()).then(work, work);
	queues.set(key, next);
	try {
		return await next;
	} finally {
		if (queues.get(key) === next) queues.delete(key);
	}
}
