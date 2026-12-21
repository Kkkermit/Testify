import {
	useMutation,
	type UseMutationResult,
	useQuery,
	useQueryClient,
	type UseQueryResult,
} from "@tanstack/react-query";
import { type NoticeFeed } from "@testify/shared";
import { acknowledgedIn } from "@/features/notices/notices.utils";
import { useOptimisticMutation } from "@/hooks/useOptimisticMutation";
import { api } from "@/lib/api";
import { keys } from "@/lib/queries";

const NOTICE_REFRESH_MS = 5 * 60_000;

export function useNoticeFeed(): UseQueryResult<NoticeFeed> {
	return useQuery({
		queryKey: keys.notices(),
		queryFn: () => api.get<NoticeFeed>("/notices"),
		refetchInterval: NOTICE_REFRESH_MS,
	});
}

export function useMarkNoticesSeen(): UseMutationResult<NoticeFeed, Error, void> {
	const client = useQueryClient();

	return useMutation({
		mutationFn: () => api.post<NoticeFeed>("/notices/seen", {}),
		onSuccess: (feed) => {
			client.setQueryData(keys.notices(), feed);
		},
	});
}

/** Shows the thumbs up at once, and the server's feed decides once it answers; giving it again changes nothing there. */
export function useAcknowledgeNotice(): UseMutationResult<NoticeFeed, Error, string> {
	return useOptimisticMutation(
		keys.notices(),
		(noticeId: string) => api.post<NoticeFeed>(`/notices/${noticeId}/ack`, {}),
		acknowledgedIn,
	);
}
