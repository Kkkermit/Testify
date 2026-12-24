import { type ChannelSummary } from "@testify/shared";
import { AlertTriangle, Check, Send } from "lucide-react";
import { useId } from "react";
import { useTranslation } from "react-i18next";
import { FieldGroup, Refusal } from "@/components/form";
import { Button } from "@/components/primitives";
import { useTestAuditLog } from "@/features/audit-log/useAuditLog";
import { channelLabel } from "@/lib/channels";

export function TestRow({
	guildId,
	channels,
	unsaved,
}: {
	guildId: string;
	channels: ChannelSummary[];
	unsaved: boolean;
}): React.JSX.Element {
	const { t } = useTranslation();
	const test = useTestAuditLog(guildId);
	const statusId = useId();

	return (
		<FieldGroup label={t("auditLog.testTitle")} hint={t("auditLog.testHint")}>
			<Button
				variant="secondary"
				className="self-start"
				disabled={unsaved || test.isPending}
				aria-describedby={statusId}
				onClick={() => {
					test.mutate();
				}}
			>
				<Send size={15} aria-hidden="true" />
				{t("auditLog.testSend")}
			</Button>

			<div id={statusId} role="status" className="text-muted-foreground text-sm empty:sr-only">
				{unsaved && t("auditLog.testSaveFirst")}
				{!unsaved && test.isPending && t("testPost.sending")}
				{!unsaved && test.data !== undefined && (
					<ul className="flex flex-col gap-2">
						{test.data.results.map(({ channelId, delivered, reason }) => (
							<li key={channelId} className="flex items-start gap-2 wrap-anywhere">
								{delivered ? (
									<Check size={16} aria-hidden="true" className="text-success mt-0.5 shrink-0" />
								) : (
									<AlertTriangle size={16} aria-hidden="true" className="text-warning mt-0.5 shrink-0" />
								)}
								<span className={delivered ? "min-w-0" : "text-warning min-w-0"}>
									{t(delivered ? "auditLog.testArrived" : "auditLog.testLost", {
										channel: channelLabel(channels, channelId, t),
									})}
									{reason !== null && ` ${reason}`}
								</span>
							</li>
						))}
					</ul>
				)}
			</div>
			{!unsaved && <Refusal error={test.error} fallback="auditLog.testFailed" />}
		</FieldGroup>
	);
}
