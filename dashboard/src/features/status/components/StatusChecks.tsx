import { type ServiceCheck, type StatusDetails, type StatusLevel } from "@testify/shared";
import { useTranslation } from "react-i18next";
import { Badge, Card, CARD_HEADING, DividedList } from "@/components/primitives";
import { LEVEL_LABEL, LEVEL_TONE, millis, serviceName } from "@/features/status/status.utils";
import { since } from "@/lib/datetime";

export function StatusChecks({ details }: { details: StatusDetails }): React.JSX.Element {
	return (
		<>
			<Checks details={details} />
			<Services services={details.services} />
		</>
	);
}

function Row({ label, detail, level }: { label: string; detail: string; level: StatusLevel }): React.JSX.Element {
	const { t } = useTranslation();

	return (
		<li className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3">
			<div className="flex min-w-0 grow basis-32 flex-col gap-1">
				<span className="text-sm font-medium">{label}</span>
				<span className="text-muted-foreground text-xs break-words">{detail}</span>
			</div>
			<Badge tone={LEVEL_TONE[level]}>{t(LEVEL_LABEL[level])}</Badge>
		</li>
	);
}

function Checks({ details }: { details: StatusDetails }): React.JSX.Element {
	const { t } = useTranslation();
	const { gateway, database, eventLoop, memory, commands } = details;

	return (
		<Card className="flex flex-col gap-4">
			<h2 className={CARD_HEADING}>{t("status.checks")}</h2>
			<DividedList>
				<Row
					label={t("status.gatewayLabel")}
					detail={
						gateway.pingMs === null
							? t("status.gatewayConnecting")
							: t("status.gatewayDetail", { ping: millis(gateway.pingMs), count: gateway.shards })
					}
					level={gateway.level}
				/>
				<Row
					label={t("status.database")}
					detail={
						database.pingMs === null
							? t("status.databaseSilent")
							: t("status.databaseDetail", { ping: millis(database.pingMs) })
					}
					level={database.level}
				/>
				<Row
					label={t("status.eventLoopLabel")}
					detail={
						eventLoop.p99Ms === null
							? t("status.notMeasured")
							: t("status.eventLoopDetail", { typical: millis(eventLoop.p50Ms), slowest: millis(eventLoop.p99Ms) })
					}
					level={eventLoop.level}
				/>
				<Row
					label={t("status.memoryLabel")}
					detail={t("status.memoryDetail", { used: memory.heapUsedMb, limit: memory.heapLimitMb, rss: memory.rssMb })}
					level={memory.level}
				/>
				<Row
					label={t("status.commands")}
					detail={
						commands.runs === 0
							? t("status.commandsIdle")
							: t("status.commandsDetail", {
									count: commands.runs,
									typical: millis(commands.p50Ms),
									slowest: millis(commands.p95Ms),
									failures: commands.failures,
								})
					}
					level={commands.level}
				/>
			</DividedList>
		</Card>
	);
}

function Services({ services }: { services: ServiceCheck[] }): React.JSX.Element {
	const { t } = useTranslation();

	return (
		<Card className="flex flex-col gap-4">
			<div className="flex flex-col gap-1">
				<h2 className={CARD_HEADING}>{t("status.services")}</h2>
				<p className="text-muted-foreground text-sm">{t("status.servicesNote")}</p>
			</div>

			{services.length === 0 ? (
				<p className="text-muted-foreground text-sm">{t("status.noServices")}</p>
			) : (
				<DividedList>
					{services.map((service) => (
						<Row
							key={service.name}
							label={serviceName(service.name)}
							detail={
								service.lastAt === null
									? t("status.neverCalled")
									: [
											t("status.lastCall", { when: since(service.lastAt) }),
											...(service.latencyMs === null ? [] : [millis(service.latencyMs)]),
											t("status.failedOf", { failures: service.failures, count: service.calls }),
										].join(" · ")
							}
							level={service.level}
						/>
					))}
				</DividedList>
			)}
		</Card>
	);
}
