import {
	useMutation,
	useQuery,
	useQueryClient,
	type UseMutationResult,
	type UseQueryResult,
} from "@tanstack/react-query";
import {
	type OpenTicketList,
	type TicketPatch,
	type TicketSettings,
	type TranscriptList,
	type TranscriptView,
} from "@testify/shared";
import { useDocumentMutation } from "@/hooks/useDocumentMutation";
import { api } from "@/lib/api";
import { keys } from "@/lib/queries";

export function useTickets(guildId: string): UseQueryResult<TicketSettings> {
	return useQuery({
		queryKey: keys.guild(guildId).tickets(),
		queryFn: () => api.get<TicketSettings>(`/guilds/${guildId}/tickets`),
	});
}

export function useSaveTickets(guildId: string): UseMutationResult<TicketSettings, Error, TicketPatch> {
	return useTicketMutation(guildId, (body) => api.patch<TicketSettings>(`/guilds/${guildId}/tickets`, body));
}

export function useDisableTickets(guildId: string): UseMutationResult<TicketSettings, Error, void> {
	return useTicketMutation(guildId, () => api.delete<TicketSettings>(`/guilds/${guildId}/tickets`));
}

function useTicketMutation<Body>(
	guildId: string,
	send: (body: Body) => Promise<TicketSettings>,
): UseMutationResult<TicketSettings, Error, Body> {
	return useDocumentMutation(keys.guild(guildId).tickets(), send, [keys.guild(guildId).overview()]);
}

export function useOpenTickets(guildId: string, enabled: boolean): UseQueryResult<OpenTicketList> {
	return useQuery({
		queryKey: keys.guild(guildId).openTickets(),
		queryFn: () => api.get<OpenTicketList>(`/guilds/${guildId}/tickets/open`),
		enabled,
	});
}

export function useCloseTicket(guildId: string): UseMutationResult<OpenTicketList, Error, string> {
	const client = useQueryClient();

	return useMutation({
		mutationFn: (channelId: string) => api.post<OpenTicketList>(`/guilds/${guildId}/tickets/open/${channelId}/close`),
		onSuccess: (list) => {
			client.setQueryData(keys.guild(guildId).openTickets(), list);
		},
		onSettled: () => {
			void client.invalidateQueries({ queryKey: keys.guild(guildId).tickets() });
			void client.invalidateQueries({ queryKey: keys.guild(guildId).transcripts() });
			void client.invalidateQueries({ queryKey: keys.guild(guildId).inbox() });
		},
	});
}

export function useTranscripts(guildId: string, enabled: boolean): UseQueryResult<TranscriptList> {
	return useQuery({
		queryKey: keys.guild(guildId).transcripts(),
		queryFn: () => api.get<TranscriptList>(`/guilds/${guildId}/tickets/transcripts`),
		enabled,
	});
}

/** Read from the post in Discord each time, so a post deleted there is gone here too. */
export function useTranscript(guildId: string, transcriptId: string): UseQueryResult<TranscriptView> {
	return useQuery({
		queryKey: keys.guild(guildId).transcript(transcriptId),
		queryFn: () => api.get<TranscriptView>(`/guilds/${guildId}/tickets/transcripts/${transcriptId}`),
		retry: false,
	});
}

export function useDeleteTranscript(guildId: string): UseMutationResult<TranscriptList, Error, string> {
	const client = useQueryClient();

	return useMutation({
		mutationFn: (transcriptId: string) =>
			api.delete<TranscriptList>(`/guilds/${guildId}/tickets/transcripts/${transcriptId}`),
		onSuccess: (list, transcriptId) => {
			client.setQueryData(keys.guild(guildId).transcripts(), list);
			client.removeQueries({ queryKey: keys.guild(guildId).transcript(transcriptId) });
		},
	});
}
