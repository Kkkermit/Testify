import {
	keepPreviousData,
	useMutation,
	useQuery,
	useQueryClient,
	type UseMutationResult,
	type UseQueryResult,
} from "@tanstack/react-query";
import {
	type ActivityPage,
	type ActivityQuery,
	type ActivitySettings,
	type ActivitySettingsPatch,
	type ActivitySummary,
	type DirectMessagePage,
} from "@testify/shared";
import { api } from "@/lib/api";
import { keys } from "@/lib/queries";

/** What the Audit tab narrows to; `before` is the paging cursor, kept apart so a filter change starts again. */
export type ActivityFilters = Omit<ActivityQuery, "before">;

function queryString(values: Record<string, string | undefined>): string {
	const params = new URLSearchParams();
	for (const [key, value] of Object.entries(values)) if (value !== undefined && value !== "") params.set(key, value);
	const query = params.toString();
	return query === "" ? "" : `?${query}`;
}

export function useActivity(filters: ActivityFilters, before: string | null): UseQueryResult<ActivityPage> {
	return useQuery({
		queryKey: keys.owner.activity(JSON.stringify(filters), before ?? ""),
		queryFn: () =>
			api.get<ActivityPage>(`/owner/audit/activity${queryString({ ...filters, before: before ?? undefined })}`),
		placeholderData: keepPreviousData,
	});
}

export function useActivitySummary(): UseQueryResult<ActivitySummary> {
	return useQuery({
		queryKey: keys.owner.activitySummary(),
		queryFn: () => api.get<ActivitySummary>("/owner/audit/summary"),
	});
}

export function useDirectMessages(user: string | null, before: string | null): UseQueryResult<DirectMessagePage> {
	return useQuery({
		queryKey: keys.owner.directMessages(user ?? "", before ?? ""),
		queryFn: () =>
			api.get<DirectMessagePage>(
				`/owner/audit/direct-messages${queryString({ user: user ?? undefined, before: before ?? undefined })}`,
			),
		placeholderData: keepPreviousData,
	});
}

export function useReplyToDirectMessage(): UseMutationResult<null, Error, { id: string; content: string }> {
	const client = useQueryClient();

	return useMutation({
		mutationFn: ({ id, content }) => api.post<null>(`/owner/audit/direct-messages/${id}/reply`, { content }),
		// The reply is itself a console action, so the trail has a new entry.
		onSuccess: () => client.invalidateQueries({ queryKey: keys.owner.activityAll() }),
	});
}

export function useActivitySettings(): UseQueryResult<ActivitySettings> {
	return useQuery({
		queryKey: keys.owner.activitySettings(),
		queryFn: () => api.get<ActivitySettings>("/owner/audit/settings"),
	});
}

export function useSetActivitySettings(): UseMutationResult<ActivitySettings, Error, ActivitySettingsPatch> {
	const client = useQueryClient();

	return useMutation({
		mutationFn: (patch: ActivitySettingsPatch) => api.patch<ActivitySettings>("/owner/audit/settings", patch),
		onSuccess: async (settings) => {
			client.setQueryData(keys.owner.activitySettings(), settings);
			await client.invalidateQueries({ queryKey: keys.owner.directMessagesAll() });
		},
	});
}
