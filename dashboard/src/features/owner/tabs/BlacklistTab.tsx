import { BLACKLIST_LIMITS } from "@testify/shared";
import { Ban, ShieldOff, UserX } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useSearchParams } from "react-router";
import { useUndo } from "@/app/undo";
import { FIELD, Field, fieldProblem, Refusal, SavingIndicator, savingStateOf, Warning } from "@/components/form";
import { Avatar, Button, Card, CARD_HEADING, EmptyState, Skeleton } from "@/components/primitives";
import { isSnowflake, snowflakeFrom } from "@/features/owner/owner.utils";
import { useBlacklist, useBlockUser, useUnblockUser } from "@/features/owner/useBlacklist";
import { useFocusAcross } from "@/hooks/useFocusAcross";
import { cn } from "@/lib/cn";

const keyOf = (userId: string): string => `blacklist:${userId}`;

export function BlacklistTab(): React.JSX.Element {
	const { t } = useTranslation();
	const rows = useBlacklist();
	const block = useBlockUser();
	const unblock = useUnblockUser();
	const undo = useUndo();
	const [params, setParams] = useSearchParams();
	const [prefilled] = useState(() => snowflakeFrom(params.get("block")));

	const [userId, setUserId] = useState(prefilled ?? "");
	const [reason, setReason] = useState("");
	const [lastBlocked, setLastBlocked] = useState<string | null>(null);
	const form = useFocusAcross(lastBlocked, { onTouch: false });

	const misshapen = userId !== "" && !isSnowflake(userId);
	const blocked = rows.data?.filter((row) => !undo.isHidden(keyOf(row.userId)));

	function submit(): void {
		block.mutate(
			{ userId, reason },
			{
				onSuccess: () => {
					setLastBlocked(userId);
					setUserId("");
					setReason("");
					setParams(
						(current) => {
							const next = new URLSearchParams(current);
							next.delete("block");
							return next;
						},
						{ replace: true },
					);
				},
			},
		);
	}

	return (
		<div className="flex flex-col gap-4">
			<Card ref={form} className="flex flex-col gap-4">
				<div>
					<h2 className={CARD_HEADING}>{t("owner.blockSomeone")}</h2>
					<p className="text-muted-foreground text-sm">{t("owner.blacklistBody")}</p>
				</div>

				<div className="grid gap-4 sm:grid-cols-[minmax(0,20rem)_1fr]">
					<Field htmlFor="blacklist-user" label={t("owner.userId")}>
						<input
							id="blacklist-user"
							value={userId}
							inputMode="numeric"
							autoComplete="off"
							placeholder="100000000000000000"
							onChange={(event) => {
								setUserId(event.target.value.trim());
							}}
							{...fieldProblem("blacklist-user", misshapen)}
							className={cn(FIELD, "font-mono")}
						/>
						{misshapen && <Warning id="blacklist-user-problem">{t("owner.idShape")}</Warning>}
					</Field>

					<Field htmlFor="blacklist-reason" label={t("owner.reasonOptional")}>
						<input
							id="blacklist-reason"
							autoFocus={prefilled !== null}
							value={reason}
							autoComplete="off"
							maxLength={BLACKLIST_LIMITS.maxReason}
							placeholder={t("owner.reasonPlaceholder")}
							onChange={(event) => {
								setReason(event.target.value);
							}}
							className={FIELD}
						/>
					</Field>
				</div>

				<div className="flex items-center gap-3">
					<Button
						variant="destructive"
						disabled={!isSnowflake(userId) || block.isPending || undo.isHidden(keyOf(userId))}
						onClick={submit}
					>
						<Ban size={15} aria-hidden="true" />
						{t("owner.blockThem")}
					</Button>
					<SavingIndicator state={savingStateOf(block.isPending, block.isSuccess && userId === "")} />
				</div>

				<Refusal error={block.error} />
			</Card>

			<Card className="flex flex-col gap-4">
				<h2 className={CARD_HEADING}>
					{t("owner.blockedAccounts")} {blocked && `(${String(blocked.length)})`}
				</h2>

				{rows.isPending && <Skeleton className="h-24 w-full" />}

				{/* "Nobody is blocked" and "the list would not load" are opposite answers on a security screen. */}
				{rows.isError && (
					<Warning>
						{t("owner.blockListFailed")}{" "}
						<button type="button" className="underline" onClick={() => void rows.refetch()}>
							{t("common.tryAgain")}
						</button>
					</Warning>
				)}

				{blocked?.length === 0 && (
					<EmptyState
						icon={<ShieldOff size={20} aria-hidden="true" />}
						title={t("owner.nobodyBlocked")}
						body={t("owner.nobodyBlockedBody")}
					/>
				)}

				{blocked !== undefined && blocked.length > 0 && (
					<ul className="flex flex-col gap-3">
						{/* The reason takes its own line below `sm`, where sharing the row would truncate it. */}
						{blocked.map((row) => (
							<li
								key={row.userId}
								className="border-border flex flex-wrap items-center gap-x-3 gap-y-2 border-b pb-3 last:border-0 last:pb-0"
							>
								<div className="order-1 flex min-w-0 flex-1 items-center gap-3">
									<Avatar name={row.tag ?? row.userId} url={row.avatarUrl} size={32} seed={row.userId} />
									<div className="min-w-0">
										{/* An account Discord no longer knows has no name, and the id is what identifies it anyway. */}
										<p className="text-sm font-medium wrap-anywhere">{row.tag ?? t("common.unknownAccount")}</p>
										<p className="text-muted-foreground font-mono text-xs">{row.userId}</p>
									</div>
								</div>

								<p className="text-muted-foreground order-3 w-full text-sm sm:order-2 wrap-anywhere sm:w-auto sm:max-w-none sm:flex-1 sm:text-right">
									{row.reason}
								</p>

								<Button
									className="order-2 sm:order-3"
									variant="ghost"
									onClick={() => {
										undo.schedule({
											key: keyOf(row.userId),
											label: t("undo.block", { name: row.tag ?? row.userId }),
											commit: () => unblock.mutateAsync(row.userId),
										});
									}}
								>
									<UserX size={16} aria-hidden="true" />
									<span className="sr-only">{t("owner.unblockNamed", { name: row.tag ?? row.userId })}</span>
								</Button>
							</li>
						))}
					</ul>
				)}
			</Card>
		</div>
	);
}
