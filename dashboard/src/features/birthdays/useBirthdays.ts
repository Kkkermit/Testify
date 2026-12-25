import { useQuery, type UseMutationResult, type UseQueryResult } from "@tanstack/react-query";
import { type BirthdayOverview, type BirthdayPatch } from "@testify/shared";
import { useOptimisticMutation, withPatch } from "@/hooks/useOptimisticMutation";
import { api } from "@/lib/api";
import { keys } from "@/lib/queries";

export function useBirthdays(guildId: string): UseQueryResult<BirthdayOverview> {
	return useQuery({
		queryKey: keys.guild(guildId).birthdays(),
		queryFn: () => api.get<BirthdayOverview>(`/guilds/${guildId}/birthdays`),
	});
}

export function useUpdateBirthdays(guildId: string): UseMutationResult<BirthdayOverview, Error, BirthdayPatch> {
	return useOptimisticMutation(
		keys.guild(guildId).birthdays(),
		(patch: BirthdayPatch) => api.patch<BirthdayOverview>(`/guilds/${guildId}/birthdays`, patch),
		withPatch,
		[keys.guild(guildId).overview()],
	);
}
