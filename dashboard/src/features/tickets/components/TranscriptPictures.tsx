import { emojiUrl, pictureSource, type TranscriptEmoji, type TranscriptImages } from "@testify/shared";
import { createContext, useContext, useState } from "react";
import { useTranslation } from "react-i18next";
import { cn } from "@/lib/cn";

/** The page's `img-src` allows Discord's CDN and data URIs, so a picture from anywhere else is left out. */
const SHOWN_FROM: ReadonlySet<string> = new Set(["cdn.discordapp.com"]);

const Pictures = createContext<TranscriptImages>({});

export const PicturesProvider = Pictures.Provider;

export function usePicture(url: string | null): string | null {
	return pictureSource(url, useContext(Pictures), SHOWN_FROM);
}

/** For what replaces a spoiler's button, which would otherwise take the focus with it. */
export function takeFocus(element: HTMLElement | null): void {
	element?.focus();
}

export function Picture({
	url,
	alt,
	className,
	width,
	height,
	spoiler = false,
}: {
	url: string | null;
	alt: string;
	className?: string;
	width?: number | undefined;
	height?: number | undefined;
	spoiler?: boolean;
}): React.JSX.Element | null {
	const { t } = useTranslation();
	const source = usePicture(url);
	const [shown, setShown] = useState(!spoiler);
	if (source === null) return null;

	const image = (
		<img
			src={source}
			alt={alt}
			width={width}
			height={height}
			loading="lazy"
			className={cn(className, !shown && "blur-2xl")}
		/>
	);
	if (!spoiler) return image;
	if (shown) {
		return (
			<span ref={takeFocus} tabIndex={-1} className="rounded-field block w-fit self-start">
				{image}
			</span>
		);
	}
	return (
		<button
			type="button"
			aria-label={t("tickets.spoiler")}
			className="rounded-field block w-fit cursor-pointer self-start overflow-hidden"
			onClick={() => {
				setShown(true);
			}}
		>
			{image}
		</button>
	);
}

/** A Unicode emoji as its character; a server's own as its picture, or `:name:` when the picture is gone. */
export function Emoji({ emoji, size }: { emoji: TranscriptEmoji; size: number }): React.JSX.Element {
	const source = usePicture(emoji.id === null ? null : emojiUrl({ id: emoji.id, animated: emoji.animated }));
	if (emoji.id === null) return <span>{emoji.name}</span>;
	if (source === null) return <span>{`:${emoji.name}:`}</span>;
	return (
		<img
			src={source}
			alt={`:${emoji.name}:`}
			title={`:${emoji.name}:`}
			width={size}
			height={size}
			loading="lazy"
			className="inline-block max-w-none align-text-bottom"
		/>
	);
}
