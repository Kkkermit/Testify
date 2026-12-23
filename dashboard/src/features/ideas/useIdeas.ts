import {
	keepPreviousData,
	useMutation,
	useQuery,
	useQueryClient,
	type UseMutationResult,
	type UseQueryResult,
} from "@tanstack/react-query";
import {
	type IdeaDecision,
	type IdeaFilter,
	type IdeaRow,
	type IdeaSettings,
	type IdeaSettingsPatch,
	type Paged,
} from "@testify/shared";
import { useDocumentMutation } from "@/hooks/useDocumentMutation";
import { api } from "@/lib/api";
import { keys } from "@/lib/queries";

export function useIdeaSettings(guildId: string): UseQueryResult<IdeaSettings> {
	return useQuery({
		queryKey: keys.guild(guildId).ideaSettings(),
		queryFn: () => api.get<IdeaSettings>(`/guilds/${guildId}/ideas`),
	});
}

export function useIdeaList(guildId: string, status: IdeaFilter, page: number): UseQueryResult<Paged<IdeaRow>> {
	return useQuery({
		queryKey: keys.guild(guildId).ideaList(status, page),
		queryFn: () => api.get<Paged<IdeaRow>>(`/guilds/${guildId}/ideas/list?status=${status}&page=${String(page)}`),
		placeholderData: keepPreviousData,
	});
}

export function useSaveIdeaSettings(guildId: string): UseMutationResult<IdeaSettings, Error, IdeaSettingsPatch> {
	return useDocumentMutation(
		keys.guild(guildId).ideaSettings(),
		(patch) => api.patch<IdeaSettings>(`/guilds/${guildId}/ideas`, patch),
		[keys.guild(guildId).overview()],
	);
}

export function useDecideIdea(
	guildId: string,
): UseMutationResult<IdeaRow, Error, { ideaId: string; decision: IdeaDecision }> {
	const client = useQueryClient();

	return useMutation({
		mutationFn: ({ ideaId, decision }) => api.post<IdeaRow>(`/guilds/${guildId}/ideas/${ideaId}/decision`, decision),
		onSettled: () =>
			Promise.all([
				client.invalidateQueries({ queryKey: keys.guild(guildId).allIdeas() }),
				client.invalidateQueries({ queryKey: keys.guild(guildId).inbox() }),
			]),
	});
}

export function useRemoveIdea(guildId: string): UseMutationResult<undefined, Error, { ideaId: string }> {
	const client = useQueryClient();

	return useMutation({
		mutationFn: ({ ideaId }) => api.delete<undefined>(`/guilds/${guildId}/ideas/${ideaId}`),
		onSettled: () =>
			Promise.all([
				client.invalidateQueries({ queryKey: keys.guild(guildId).allIdeas() }),
				client.invalidateQueries({ queryKey: keys.guild(guildId).inbox() }),
			]),
	});
}
