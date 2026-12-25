import { type QueryKey, useMutation, type UseMutationResult, useQueryClient } from "@tanstack/react-query";
import { useRef } from "react";

interface Snapshot<Data> {
	previous: Data | undefined;
	/** False when another write was already on its way, so `previous` holds that write's optimistic value. */
	trusted: boolean;
}

/** The cached answer with the change laid over it; JSON drops an undefined field, so no caller sends one. */
export function withPatch<Data extends object>(current: Data, patch: object): Data {
	return { ...current, ...patch };
}

export function useOptimisticMutation<Data, Input>(
	key: QueryKey,
	send: (input: Input) => Promise<Data>,
	optimistic: (current: Data, input: Input) => Data,
	alsoStale: readonly QueryKey[] = [],
): UseMutationResult<Data, Error, Input, Snapshot<Data>> {
	const client = useQueryClient();
	const overlapped = useRef(false);
	const alone = (): boolean => client.isMutating({ mutationKey: key }) === 1;

	return useMutation({
		mutationKey: key,
		mutationFn: send,
		onMutate: async (input) => {
			const trusted = alone();
			if (!trusted) overlapped.current = true;
			// Or an in-flight read lands after the optimistic write and undoes it.
			await client.cancelQueries({ queryKey: key });
			const previous = client.getQueryData<Data>(key);

			if (previous !== undefined) client.setQueryData(key, optimistic(previous, input));

			return { previous, trusted };
		},
		onError: (_error, _input, snapshot) => {
			if (alone() && snapshot?.trusted === true && snapshot.previous !== undefined) {
				client.setQueryData(key, snapshot.previous);
			}
		},
		onSuccess: (data) => {
			if (alone()) client.setQueryData(key, data);
		},
		onSettled: (_data, error) => {
			if (!alone()) return;
			// Overlapping writes can be answered in any order, and a refusal cannot say what is stored, so a read decides.
			const settled = error === null && !overlapped.current;
			overlapped.current = false;
			for (const queryKey of settled ? alsoStale : [key, ...alsoStale]) void client.invalidateQueries({ queryKey });
		},
	});
}
