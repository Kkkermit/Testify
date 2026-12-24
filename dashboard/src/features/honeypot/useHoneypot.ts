import { useQuery, type UseMutationResult, type UseQueryResult } from "@tanstack/react-query";
import { type HoneypotOverview, type HoneypotPatch } from "@testify/shared";
import { withPatch } from "@/features/honeypot/honeypot.utils";
import { useDocumentMutation } from "@/hooks/useDocumentMutation";
import { useOptimisticMutation } from "@/hooks/useOptimisticMutation";
import { api } from "@/lib/api";
import { keys } from "@/lib/queries";

export function useHoneypot(guildId: string): UseQueryResult<HoneypotOverview> {
	return useQuery({
		queryKey: keys.guild(guildId).honeypot(),
		queryFn: () => api.get<HoneypotOverview>(`/guilds/${guildId}/honeypot`),
	});
}

export function useUpdateHoneypot(guildId: string): UseMutationResult<HoneypotOverview, Error, HoneypotPatch> {
	return useOptimisticMutation(
		keys.guild(guildId).honeypot(),
		(patch: HoneypotPatch) => api.patch<HoneypotOverview>(`/guilds/${guildId}/honeypot`, patch),
		withPatch,
		[keys.guild(guildId).overview()],
	);
}

export function usePostHoneypotWarning(guildId: string): UseMutationResult<HoneypotOverview, Error, undefined> {
	return useDocumentMutation(keys.guild(guildId).honeypot(), () =>
		api.post<HoneypotOverview>(`/guilds/${guildId}/honeypot/warning`),
	);
}
