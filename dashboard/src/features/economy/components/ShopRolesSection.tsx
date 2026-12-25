import { SHOP_ROLE_LIMITS, type ShopRole } from "@testify/shared";
import { Tag, X } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ErrorState } from "@/app/ErrorState";
import { FIELD, Field, fieldProblem, Refusal, savesOnLeave, SELECT, Warning } from "@/components/form";
import { RoleSwatch } from "@/components/form/RoleSwatch";
import { Button, Card, DividedList, EmptyState, SectionHeading, Skeleton } from "@/components/primitives";
import { useRemoveShopRole, useSellShopRole, useShopRoles } from "@/features/economy/useShopRoles";
import { useRoles } from "@/features/levelling/useLevelling";
import { useDraft } from "@/hooks/useDraft";
import { cn } from "@/lib/cn";
import { formatNumber } from "@/lib/intl";
import { numberIn } from "@/lib/numberIn";

/** Roles members can buy in the shop: nothing that moderates, and nothing the bot cannot give. */
export function ShopRolesSection({ guildId }: { guildId: string }): React.JSX.Element {
	const { t } = useTranslation();
	const shop = useShopRoles(guildId);
	const roles = useRoles(guildId);
	const sell = useSellShopRole(guildId);
	const remove = useRemoveShopRole(guildId);
	const [roleId, setRoleId] = useState("");
	const [price, setPrice] = useState("");

	const listed = new Set((shop.data?.roles ?? []).map((entry) => entry.roleId));
	const canManage = shop.data?.canManage === true;
	const offerable = (roles.data ?? []).filter(
		(role) => role.id !== guildId && !role.managed && !role.powerful && role.assignableByBot && !listed.has(role.id),
	);
	const amount = numberIn(price, SHOP_ROLE_LIMITS.minPrice, SHOP_ROLE_LIMITS.maxPrice);
	const failed = shop.isLoadingError ? shop : roles.isLoadingError ? roles : null;
	const full = (shop.data?.roles.length ?? 0) >= SHOP_ROLE_LIMITS.max;
	const removedLast = remove.submittedAt > sell.submittedAt;
	const refused = removedLast ? remove.error : sell.error;
	const refusedRole = removedLast ? remove.variables : sell.variables?.roleId;

	return (
		<section aria-labelledby="shop-roles" className="flex flex-col gap-3">
			<SectionHeading as="h2" id="shop-roles" count={shop.data?.roles.length}>
				{t("economy.shopRoles")}
			</SectionHeading>
			<p className="text-muted-foreground text-sm">{t("economy.shopRolesBody")}</p>

			{failed !== null ? (
				<ErrorState as="h2" error={failed.error} onRetry={() => void failed.refetch()} />
			) : shop.data === undefined || roles.isPending ? (
				<Skeleton className="h-24 w-full" />
			) : (
				<Card padding={shop.data.roles.length === 0 ? "compact" : "none"}>
					{shop.data.roles.length === 0 ? (
						<EmptyState
							icon={<Tag size={20} />}
							title={t("economy.shopRolesEmptyTitle")}
							body={t("economy.shopRolesEmptyBody")}
						/>
					) : (
						<DividedList className="rounded-card border-0">
							{shop.data.roles.map((entry) => (
								<ShopRoleRow
									key={entry.roleId}
									entry={entry}
									canManage={canManage}
									busy={sell.isPending || remove.isPending}
									failure={refusedRole === entry.roleId ? refused : null}
									onPrice={(next) => {
										sell.mutate({ roleId: entry.roleId, price: next });
									}}
									onRemove={() => {
										remove.mutate(entry.roleId);
									}}
								/>
							))}
						</DividedList>
					)}
				</Card>
			)}

			{failed !== null || shop.data === undefined || roles.isPending ? null : !canManage ? (
				<Warning>{t("economy.shopRolesNeedManageRoles")}</Warning>
			) : full ? (
				<Warning>{t("economy.shopRolesFull", { max: SHOP_ROLE_LIMITS.max })}</Warning>
			) : (
				<form
					className="flex flex-wrap items-end gap-3"
					onSubmit={(event) => {
						event.preventDefault();
						if (roleId === "" || amount === null) return;
						sell.mutate(
							{ roleId, price: amount },
							{
								onSuccess: () => {
									setRoleId("");
									setPrice("");
								},
							},
						);
					}}
				>
					<Field label={t("economy.shopRole")} htmlFor="shop-role">
						<select
							id="shop-role"
							className={SELECT}
							value={roleId}
							onChange={(event) => {
								setRoleId(event.target.value);
							}}
						>
							<option value="" disabled>
								{t("economy.chooseRole")}
							</option>
							{offerable.map((role) => (
								<option key={role.id} value={role.id}>
									{role.name}
								</option>
							))}
						</select>
					</Field>
					<Field label={t("economy.shopPrice")} htmlFor="shop-price">
						<input
							id="shop-price"
							{...fieldProblem("shop-price", price !== "" && amount === null)}
							inputMode="numeric"
							value={price}
							onChange={(event) => {
								setPrice(event.target.value);
							}}
							className={cn(FIELD, "max-w-40 font-mono tabular-nums")}
						/>
						{price !== "" && amount === null && <PriceRange id="shop-price-problem" />}
					</Field>
					<Button type="submit" disabled={sell.isPending || roleId === "" || amount === null}>
						{t("economy.putOnSale")}
					</Button>
				</form>
			)}
			{(refusedRole === undefined || !listed.has(refusedRole)) && <Refusal error={refused} />}
		</section>
	);
}

function PriceRange({ id }: { id: string }): React.JSX.Element {
	const { t } = useTranslation();

	return (
		<Warning id={id}>
			{t("common.outOfRange", {
				min: formatNumber(SHOP_ROLE_LIMITS.minPrice),
				max: formatNumber(SHOP_ROLE_LIMITS.maxPrice),
			})}
		</Warning>
	);
}

function ShopRoleRow({
	entry,
	canManage,
	busy,
	failure,
	onPrice,
	onRemove,
}: {
	entry: ShopRole;
	canManage: boolean;
	busy: boolean;
	failure: Error | null;
	onPrice: (price: number) => void;
	onRemove: () => void;
}): React.JSX.Element {
	const { t } = useTranslation();
	const [text, setText] = useDraft(String(entry.price));
	const amount = numberIn(text, SHOP_ROLE_LIMITS.minPrice, SHOP_ROLE_LIMITS.maxPrice);
	const name = entry.name ?? t("economy.deletedRole");
	const id = `shop-price-${entry.roleId}`;

	return (
		<li
			className="flex flex-wrap items-center gap-x-4 gap-y-2 px-6 py-3 text-sm"
			{...savesOnLeave(() => {
				if (amount !== null && amount !== entry.price) onPrice(amount);
			})}
		>
			<div className="flex min-w-0 grow basis-40 flex-col gap-1">
				<RoleSwatch name={name} colour={entry.colour} />
				{entry.problem !== null && <span className="text-warning text-xs">{entry.problem}</span>}
			</div>
			{!canManage ? (
				<span className="font-mono text-sm tabular-nums">{formatNumber(entry.price)}</span>
			) : (
				<>
					<label htmlFor={id} className="sr-only">
						{t("economy.priceOf", { name })}
					</label>
					<input
						id={id}
						inputMode="numeric"
						value={text}
						{...fieldProblem(id, amount === null)}
						onChange={(event) => {
							setText(event.target.value);
						}}
						className={cn(FIELD, "max-w-32 font-mono tabular-nums")}
					/>
					<Button
						variant="secondary"
						disabled={busy}
						onClick={onRemove}
						aria-label={t("economy.takeOffSale", { name })}
					>
						<X size={15} aria-hidden="true" />
					</Button>
				</>
			)}
			{amount === null && <PriceRange id={`${id}-problem`} />}
			<Refusal error={failure} />
		</li>
	);
}
