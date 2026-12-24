import {
	type ChannelSummary,
	DEFAULT_HONEYPOT_MESSAGE,
	HONEYPOT_LIMITS,
	type HoneypotOverview,
	type MarkdownNames,
} from "@testify/shared";
import { useTranslation } from "react-i18next";
import { LeaveGuard } from "@/app/LeaveGuard";
import {
	Counter,
	FIELD,
	Field,
	FieldGroup,
	fieldProblem,
	Refusal,
	savesOnLeave,
	SettingRows,
	Warning,
} from "@/components/form";
import { Button, DiscordPreview } from "@/components/primitives";
import { useBotLook } from "@/features/auth/useBot";
import { permissionLabel } from "@/features/commands/permissions.labels";
import { WARNING_HEADING } from "@/features/honeypot/honeypot.utils";
import { DiscordMarkdown } from "@/features/tickets/components/DiscordMarkdown";
import { useAsksBeforeClosing } from "@/hooks/useAsksBeforeClosing";
import { useDraft } from "@/hooks/useDraft";
import { useFocusAcross } from "@/hooks/useFocusAcross";
import { BUILT_IN_BOT_NAME } from "@/lib/brand";
import { channelLabel } from "@/lib/channels";
import { cn } from "@/lib/cn";
import { markupWarning, sanitiseInput, textChanged } from "@/lib/sanitise";

const ID = "honeypot-message";

export function WarningPanel({
	settings,
	channels,
	watching,
	posting,
	refusal,
	onSave,
	onPost,
}: {
	settings: HoneypotOverview;
	channels: ChannelSummary[];
	/** Whether the trap is on in a channel that still exists, which is when a warning should be there. */
	watching: boolean;
	posting: boolean;
	refusal: Error | null;
	onSave: (message: string) => Promise<unknown>;
	onPost: () => void;
}): React.JSX.Element {
	const { t } = useTranslation();
	const [draft, setDraft] = useDraft(settings.message);
	const usual = settings.message === DEFAULT_HONEYPOT_MESSAGE;
	const gone = watching && settings.canPost && !settings.warningPosted;
	const dirty = textChanged(draft, settings.message);
	const markup = markupWarning(draft);
	const box = useFocusAcross([dirty, usual, gone].join(), { quietly: true });
	const channel = channelLabel(channels, settings.channelId, t);
	useAsksBeforeClosing(dirty);

	function write(message: string): void {
		void onSave(message).catch(() => {
			setDraft(draft);
		});
	}

	function save(): void {
		if (!dirty || markup !== null) return;
		const message = sanitiseInput(draft).trim();
		if (message === "" && usual) setDraft(settings.message);
		else write(message);
	}

	return (
		<SettingRows title={t("honeypot.warning")} description={t("honeypot.warningBody")}>
			<Field label={t("honeypot.message")} hint={t("honeypot.messageHint")} htmlFor={ID}>
				{/* The buttons are part of the field, so pressing one does not leave it and save it first. */}
				<div ref={box} className="contents" {...savesOnLeave(save)}>
					<LeaveGuard when={dirty && markup !== null} />
					<textarea
						id={ID}
						rows={6}
						value={draft}
						maxLength={HONEYPOT_LIMITS.maxMessage}
						{...fieldProblem(ID, markup !== null)}
						onChange={(event) => {
							setDraft(event.target.value);
						}}
						className={cn(FIELD, "resize-y")}
					/>
					<Counter used={draft.length} max={HONEYPOT_LIMITS.maxMessage} />
					{markup !== null && <Warning id={`${ID}-problem`}>{markup}</Warning>}
					{watching && !settings.canPost && (
						<Warning>
							{t("honeypot.cannotWarn", {
								channel,
								view: permissionLabel("ViewChannel", t),
								send: permissionLabel("SendMessages", t),
							})}
						</Warning>
					)}
					{gone && <Warning>{t("honeypot.warningGone", { channel })}</Warning>}

					{(dirty || !usual || gone) && (
						<div className="flex flex-wrap items-center gap-3">
							{dirty && (
								<Button onClick={save} disabled={markup !== null}>
									{t("common.save")}
								</Button>
							)}
							{dirty && (
								<Button
									variant="ghost"
									onClick={() => {
										setDraft(settings.message);
									}}
								>
									{t("common.discard")}
								</Button>
							)}
							{gone && (
								<Button variant="secondary" disabled={posting} onClick={onPost}>
									{t("honeypot.postAgain")}
								</Button>
							)}
							{!usual && (
								<Button
									variant="secondary"
									onClick={() => {
										write("");
									}}
								>
									{t("honeypot.useUsual")}
								</Button>
							)}
						</div>
					)}
					<Refusal error={refusal} />
				</div>
			</Field>

			<FieldGroup label={t("common.preview")}>
				<Preview text={draft.trim() === "" ? DEFAULT_HONEYPOT_MESSAGE : draft} channels={channels} />
			</FieldGroup>
		</SettingRows>
	);
}

function Preview({ text, channels }: { text: string; channels: ChannelSummary[] }): React.JSX.Element {
	const bot = useBotLook();
	const names: MarkdownNames = {
		people: {},
		roles: {},
		channels: Object.fromEntries(channels.map((channel) => [channel.id, channel.name ?? undefined])),
	};

	return (
		<DiscordPreview name={bot.name ?? BUILT_IN_BOT_NAME} avatarUrl={bot.avatarUrl}>
			<div className="border-destructive bg-card rounded-r-field mt-1 border-l-4 p-3 text-sm wrap-anywhere">
				<DiscordMarkdown text={`${WARNING_HEADING}\n${text}`} names={names} />
			</div>
		</DiscordPreview>
	);
}
