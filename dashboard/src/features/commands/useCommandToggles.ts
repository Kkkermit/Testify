import { useQuery, type UseMutationResult, type UseQueryResult } from "@tanstack/react-query";
import { type CommandToggleState, type CommandTogglePut } from "@testify/shared";
import { useOptimisticMutation } from "@/hooks/useOptimisticMutation";
import { api } from "@/lib/api";
import { keys } from "@/lib/queries";

function pathFor(guildId: string | null): string {
	return guildId === null ? "/owner/commands" : `/guilds/${guildId}/commands`;
}

export function useCommandToggles(guildId: string | null, enabled = true): UseQueryResult<CommandToggleState> {
	return useQuery({
		queryKey: keys.commandToggles(guildId),
		queryFn: () => api.get<CommandToggleState>(pathFor(guildId)),
		enabled,
	});
}

export function useSaveCommandToggles(
	guildId: string | null,
): UseMutationResult<CommandToggleState, Error, CommandTogglePut> {
	return useOptimisticMutation(
		keys.commandToggles(guildId),
		(body: CommandTogglePut) => api.put<CommandToggleState>(pathFor(guildId), body),
		(current, body) => ({ ...current, disabled: body.disabled }),
	);
}
