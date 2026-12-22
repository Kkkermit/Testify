import { useMutation, type UseMutationResult, useQuery, type UseQueryResult } from "@tanstack/react-query";
import { type SupportCatalogueEntry, type SupportIndex, type SupportReply, SupportSearch } from "@testify/shared";
import { useMemo } from "react";
import { api } from "@/lib/api";
import { keys } from "@/lib/queries";

function useSupportIndex(): UseQueryResult<SupportIndex> {
	return useQuery({ queryKey: keys.support(), queryFn: () => api.get<SupportIndex>("/support"), staleTime: Infinity });
}

export function useSupportSearch(): {
	entries: SupportCatalogueEntry[];
	search: SupportSearch<SupportCatalogueEntry> | null;
	index: UseQueryResult<SupportIndex>;
} {
	const index = useSupportIndex();

	const catalogue = useMemo(() => {
		const entries = index.data?.articles ?? [];
		return { entries, search: entries.length === 0 ? null : new SupportSearch(entries) };
	}, [index.data]);
	return { ...catalogue, index };
}

export function useSupportArticle(id: string | null): UseQueryResult<SupportReply> {
	return useQuery({
		queryKey: keys.supportArticle(id ?? ""),
		queryFn: () => api.get<SupportReply>(`/support/articles/${encodeURIComponent(id ?? "")}`),
		enabled: id !== null,
		staleTime: Infinity,
	});
}

export function useAskSupport(): UseMutationResult<SupportReply, Error, string> {
	return useMutation({ mutationFn: (question: string) => api.post<SupportReply>("/support/ask", { question }) });
}
