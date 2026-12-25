import { type RoleMenuBody, type RoleMenuEntry } from "@testify/shared";
import { ListChecks } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useParams } from "react-router";
import { ErrorState } from "@/app/ErrorState";
import { LeaveGuard } from "@/app/LeaveGuard";
import { useUndo } from "@/app/undo";
import { postableChannels, SavingIndicator, savingStateOf, Warning } from "@/components/form";
import { Card, EmptyState, PageHeader, SectionHeading, Skeleton, Summary } from "@/components/primitives";
import { NeedsPermission } from "@/features/guild-overview/components/NeedsPermission";
import { useGuildOverview } from "@/features/guild-overview/useGuildOverview";
import { useLacks } from "@/features/guild-overview/useLacks";
import { useChannels, useRoles } from "@/features/levelling/useLevelling";
import { RoleMenuForm } from "@/features/role-menus/components/RoleMenuForm";
import { RoleMenuRow } from "@/features/role-menus/components/RoleMenuRow";
import {
	draftChanged,
	draftOf,
	emptyDraft,
	type RoleMenuDraft,
	roleMenuSummary,
} from "@/features/role-menus/roleMenus.utils";
import {
	useCreateRoleMenu,
	usePublishRoleMenu,
	useRemoveRoleMenu,
	useRoleMenus,
	useUpdateRoleMenu,
} from "@/features/role-menus/useRoleMenus";
import { useFocusAcross } from "@/hooks/useFocusAcross";
import { usePageTitle } from "@/hooks/usePageTitle";
import { refusalText } from "@/lib/api";

const NEW_MENU = "new";

export function RoleMenusPage(): React.JSX.Element {
	const { t } = useTranslation();
	const { guildId = "" } = useParams();

	const list = useRoleMenus(guildId);
	const channels = useChannels(guildId);
	const roles = useRoles(guildId);
	const overview = useGuildOverview(guildId);
	const create = useCreateRoleMenu(guildId);
	const update = useUpdateRoleMenu(guildId);
	const publish = usePublishRoleMenu(guildId);
	const remove = useRemoveRoleMenu(guildId);
	const blocked = useLacks(guildId)("ManageRoles");
	const undo = useUndo();
	const [editing, setEditing] = useState<string | null>(null);
	/** By menu, so opening one sets aside what is half written in another rather than throwing it away. */
	const [drafts, setDrafts] = useState<Record<string, RoleMenuDraft | undefined>>({});
	const formBox = useFocusAcross(editing);

	usePageTitle(t("roleMenus.title"), overview.data?.name);

	if (list.isLoadingError) return <ErrorState error={list.error} onRetry={() => void list.refetch()} />;
	if (channels.isLoadingError) return <ErrorState error={channels.error} onRetry={() => void channels.refetch()} />;
	// Without the server's roles every menu would read as offering deleted ones.
	if (roles.isLoadingError) return <ErrorState error={roles.error} onRetry={() => void roles.refetch()} />;
	if (list.isPending || roles.isPending || channels.isPending) return <Skeleton className="h-96 w-full" />;

	const keyOf = (menuId: string): string => `role-menu:${guildId}:${menuId}`;
	const menus = list.data.menus.filter((menu) => !undo.isHidden(keyOf(menu.id)));
	const editingMenu = menus.find((menu) => menu.id === editing) ?? null;
	const formKey = editingMenu?.id ?? NEW_MENU;
	const savedOf = (menu: RoleMenuEntry | null): RoleMenuDraft =>
		menu === null ? emptyDraft() : draftOf(menu, roles.data);
	const unsaved = [null, ...menus].some((menu) => {
		const draft = drafts[menu?.id ?? NEW_MENU];
		return draft !== undefined && draftChanged(savedOf(menu), draft);
	});
	const full = list.data.menus.length >= list.data.limit;
	const busy = create.isPending || update.isPending || publish.isPending || remove.isPending;
	const message = (error: Error | null, fallback: string): string | null =>
		error === null ? null : refusalText(error, fallback);

	function setDraft(draft?: RoleMenuDraft): void {
		setDrafts((all) => ({ ...all, [formKey]: draft }));
	}

	function finish(): void {
		setDraft();
		setEditing(null);
	}

	function save(body: RoleMenuBody): void {
		if (editingMenu === null) create.mutate(body, { onSuccess: finish });
		else update.mutate({ menuId: editingMenu.id, body }, { onSuccess: finish });
	}

	const formError = message(editingMenu === null ? create.error : update.error, t("common.couldNotSave"));
	const actionError =
		message(publish.error, t("common.didNotWork")) ?? message(remove.error, t("common.couldNotRemove"));

	return (
		<>
			<LeaveGuard when={unsaved && !busy} />
			<PageHeader
				server={overview.data}
				title={t("roleMenus.title")}
				subtitle={t("roleMenus.subtitle")}
				action={<SavingIndicator state={savingStateOf(busy, create.isSuccess || update.isSuccess)} />}
			/>

			<Summary>{roleMenuSummary(menus, t)}</Summary>

			<section aria-labelledby="menus-heading" className="flex flex-col gap-3">
				<SectionHeading
					as="h2"
					id="menus-heading"
					count={t("roleMenus.countOf", { used: list.data.menus.length, limit: list.data.limit })}
				>
					{t("roleMenus.inUse")}
				</SectionHeading>

				{menus.length === 0 ? (
					<Card>
						<EmptyState
							icon={<ListChecks size={28} />}
							title={t("roleMenus.emptyTitle")}
							body={t("roleMenus.emptyBody")}
						/>
					</Card>
				) : (
					<ul className="flex flex-col gap-3">
						{menus.map((menu) => (
							<RoleMenuRow
								key={menu.id}
								menu={menu}
								channels={channels.data}
								roles={roles.data}
								busy={busy}
								readOnly={blocked}
								onEdit={() => {
									setEditing(menu.id);
								}}
								onPublish={() => {
									publish.mutate({ menuId: menu.id });
								}}
								onRemove={() => {
									if (editing === menu.id) setEditing(null);
									undo.schedule({
										key: keyOf(menu.id),
										label: t("undo.roleMenu", { title: menu.title }),
										commit: () => remove.mutateAsync({ menuId: menu.id }),
									});
								}}
							/>
						))}
					</ul>
				)}

				{actionError !== null && <Warning urgent>{actionError}</Warning>}
			</section>

			{blocked ? (
				<NeedsPermission permission="ManageRoles" />
			) : editingMenu === null && full ? (
				<Warning>{t("roleMenus.full")}</Warning>
			) : (
				<div ref={formBox} className="contents">
					<RoleMenuForm
						key={formKey}
						draft={drafts[formKey] ?? savedOf(editingMenu)}
						editing={editingMenu?.title ?? null}
						channels={postableChannels(channels.data)}
						roles={roles.data}
						saving={busy}
						error={formError}
						onDraft={setDraft}
						onSave={save}
						{...(editingMenu === null ? {} : { onCancel: finish })}
					/>
				</div>
			)}
		</>
	);
}
