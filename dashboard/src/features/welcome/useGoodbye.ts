import { useQuery, type UseMutationResult, type UseQueryResult } from "@tanstack/react-query";
import { type GoodbyePatch, type GoodbyeSettings } from "@testify/shared";
import { useOptimisticMutation, withPatch } from "@/hooks/useOptimisticMutation";
import { api } from "@/lib/api";
import { keys } from "@/lib/queries";

export function useGoodbye(guildId: string): UseQueryResult<GoodbyeSettings> {
	return useQuery({
		queryKey: keys.guild(guildId).goodbye(),
		queryFn: () => api.get<GoodbyeSettings>(`/guilds/${guildId}/goodbye`),
	});
}

export function useUpdateGoodbye(guildId: string): UseMutationResult<GoodbyeSettings, Error, GoodbyePatch> {
	return useOptimisticMutation(
		keys.guild(guildId).goodbye(),
		(patch: GoodbyePatch) => api.patch<GoodbyeSettings>(`/guilds/${guildId}/goodbye`, patch),
		withPatch,
		[keys.guild(guildId).overview()],
	);
}
