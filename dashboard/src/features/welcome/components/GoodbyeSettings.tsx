import { type ChannelSummary, GOODBYE_STYLES, type GoodbyeSettings as Goodbye } from "@testify/shared";
import { useTranslation } from "react-i18next";
import { ErrorState } from "@/app/ErrorState";
import {
	ChannelPicker,
	FieldGroup,
	Refusal,
	SavingIndicator,
	savingStateOf,
	SettingRows,
	Toggle,
	Warning,
} from "@/components/form";
import { Skeleton } from "@/components/primitives";
import { SendTest } from "@/features/test-post/SendTest";
import { GreetingPreview } from "@/features/welcome/components/GreetingPreview";
import { MessageEditor } from "@/features/welcome/components/MessageEditor";
import { StyleChoice } from "@/features/welcome/components/StyleChoice";
import { useGoodbye, useUpdateGoodbye } from "@/features/welcome/useGoodbye";
import { useDraft } from "@/hooks/useDraft";

export function GoodbyeSettings({
	guildId,
	channels,
	guildName,
	memberCount,
}: {
	guildId: string;
	channels: ChannelSummary[];
	guildName: string;
	memberCount: number;
}): React.JSX.Element {
	const { t } = useTranslation();
	const config = useGoodbye(guildId);
	const update = useUpdateGoodbye(guildId);
	const [draft = "", setDraft] = useDraft(config.data?.message);

	if (config.isLoadingError) return <ErrorState as="h2" error={config.error} onRetry={() => void config.refetch()} />;
	if (config.isPending) return <Skeleton className="h-72 w-full" />;

	const goodbye: Goodbye = config.data;
	// The bot refuses to switch goodbyes on with nowhere to post them.
	const needsChannel = goodbye.channelId === null;
	const cannotSend = !goodbye.canSend && channels.some(({ id }) => id === goodbye.channelId);
	const refusedWhere = update.variables?.channelId !== undefined || update.variables?.enabled !== undefined;

	return (
		<SettingRows
			title={t("goodbye.heading")}
			action={<SavingIndicator state={savingStateOf(update.isPending, update.isSuccess)} />}
		>
			<ChannelPicker
				label={t("goodbye.sendTo")}
				channels={channels}
				value={goodbye.channelId}
				allowNone={false}
				problem={cannotSend ? <Warning>{t("goodbye.cannotSend")}</Warning> : null}
				onChange={(channelId) => {
					update.mutate({ channelId });
				}}
			/>

			<Toggle
				label={t("goodbye.say")}
				hint={needsChannel ? t("goodbye.pickFirst") : t("goodbye.sayHint")}
				checked={goodbye.enabled}
				disabled={needsChannel}
				onChange={(enabled) => {
					update.mutate({ enabled });
				}}
			/>
			{refusedWhere && <Refusal error={update.error} />}

			<FieldGroup label={t("welcome.sentAs")}>
				{GOODBYE_STYLES.map((style) => (
					<StyleChoice
						key={style}
						group="goodbye-style"
						style={style}
						checked={goodbye.style === style}
						disabled={needsChannel}
						onChange={() => {
							update.mutate({ style });
						}}
					/>
				))}
			</FieldGroup>

			<MessageEditor
				id="goodbye-message"
				label={t("goodbye.message")}
				saveLabel={t("goodbye.saveMessage")}
				draft={draft}
				saved={goodbye.message}
				disabled={needsChannel}
				onDraft={setDraft}
				onSave={(message) => update.mutateAsync({ message })}
			>
				<GreetingPreview
					message={draft}
					style={goodbye.style}
					guildName={guildName}
					memberCount={memberCount}
					leaving
				/>
				<p className="text-muted-foreground text-xs">{t("goodbye.mentionNote")}</p>
				<SendTest test={{ kind: "goodbye", message: draft, style: goodbye.style }} />
			</MessageEditor>

			{!refusedWhere && <Refusal error={update.error} />}
		</SettingRows>
	);
}
