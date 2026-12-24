import {
	useMutation,
	useQuery,
	useQueryClient,
	type UseMutationResult,
	type UseQueryResult,
} from "@tanstack/react-query";
import { type AuditLogConfigResponse, type AuditLogPatch, type AuditLogTestResult } from "@testify/shared";
import { api } from "@/lib/api";
import { keys } from "@/lib/queries";

export function useAuditLog(guildId: string): UseQueryResult<AuditLogConfigResponse> {
	return useQuery({
		queryKey: keys.guild(guildId).auditLog(),
		queryFn: () => api.get<AuditLogConfigResponse>(`/guilds/${guildId}/audit-log`),
	});
}

export function useSaveAuditLog(guildId: string): UseMutationResult<AuditLogConfigResponse, Error, AuditLogPatch> {
	const client = useQueryClient();

	return useMutation({
		mutationFn: (patch: AuditLogPatch) => api.patch<AuditLogConfigResponse>(`/guilds/${guildId}/audit-log`, patch),
		onSuccess: (config) => {
			client.setQueryData(keys.guild(guildId).auditLog(), config);
		},
		onSettled: () => {
			void client.invalidateQueries({ queryKey: keys.guild(guildId).overview() });
		},
	});
}

/** Reads the settings again afterwards, since a channel a test could not reach is one the page should mark. */
export function useTestAuditLog(guildId: string): UseMutationResult<AuditLogTestResult, Error, void> {
	const client = useQueryClient();

	return useMutation({
		mutationFn: () => api.post<AuditLogTestResult>(`/guilds/${guildId}/audit-log/test`),
		onSettled: () => {
			void client.invalidateQueries({ queryKey: keys.guild(guildId).auditLog() });
		},
	});
}
