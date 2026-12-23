import { type ReactNode, type RefCallback, type SubmitEvent, useId } from "react";
import { RowLayout } from "@/components/form/rowLayout";
import { CARD_HEADING } from "@/components/primitives/textStyles";

export function SettingRows({
	title,
	description,
	action,
	onSubmit,
	ref,
	children,
}: {
	title?: string;
	description?: ReactNode;
	action?: ReactNode;
	onSubmit?: (event: SubmitEvent<HTMLFormElement>) => void;
	ref?: RefCallback<HTMLElement>;
	children: ReactNode;
}): React.JSX.Element {
	const headingId = useId();
	const Panel = onSubmit === undefined ? "section" : "form";

	return (
		<Panel
			{...(ref === undefined ? {} : { ref })}
			{...(title === undefined ? {} : { "aria-labelledby": headingId })}
			{...(onSubmit === undefined ? {} : { onSubmit })}
			className="bg-card border-border rounded-card divide-border divide-y border [&>*]:px-6 [&>*]:py-4 [&>p]:max-w-none"
		>
			{(title !== undefined || description !== undefined) && (
				<div data-panel-head="" className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2">
					<div className="min-w-0 grow basis-64">
						{title !== undefined && (
							<h2 id={headingId} className={CARD_HEADING}>
								{title}
							</h2>
						)}
						{description !== undefined && <p className="text-muted-foreground text-sm">{description}</p>}
					</div>
					{action}
				</div>
			)}
			<RowLayout.Provider value>{children}</RowLayout.Provider>
		</Panel>
	);
}
