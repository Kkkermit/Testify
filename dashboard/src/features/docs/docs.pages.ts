import { headingName, headingTexts, inlineText, sectionsOf, withoutMarkup } from "@/features/docs/markdown.utils";
import { type MarkdownSource } from "@/features/docs/markdownDoc.utils";
import { type TranslationKey } from "@/i18n";

export const DOC_FILES = [
	"README.md",
	"docs/conventions/structure.md",
	"docs/conventions/command-flow.md",
	"docs/conventions/naming.md",
	"docs/conventions/imports.md",
	"docs/conventions/adding-a-command.md",
	"docs/conventions/adding-an-event.md",
	"docs/conventions/panels.md",
	"docs/conventions/components-v2.md",
	"docs/conventions/verifying.md",
	"docs/conventions/testing.md",
	"docs/conventions/style.md",
	"docs/conventions/git.md",
	"docs/conventions/ci.md",
	"docs/setup.md",
	"docs/features.md",
	"docs/comparison.md",
	"docs/showcase.md",
	"docs/website-and-dashboard.md",
	"docs/faq.md",
	"docs/hosting.md",
	"docs/customising.md",
	"docs/analytics.md",
	"docs/commands.md",
	"docs/contributing.md",
	"docs/security.md",
	"docs/dashboard/guide.md",
	"docs/articles/discord-bot-code-that-works.md",
	"docs/articles/typescript-discord-bot-source-code.md",
	"docs/articles/discord-bot-with-a-web-dashboard.md",
	"docs/articles/discord-ticket-bot.md",
	"docs/articles/discord-casino-and-economy-bot.md",
	"docs/articles/discord-levelling-bot.md",
	"docs/articles/discord-music-bot-not-working.md",
	"docs/articles/one-command-two-surfaces.md",
	"docs/articles/a-negative-number-that-minted-money.md",
	"docs/articles/switching-features-off.md",
	"docs/articles/testing-on-three-operating-systems.md",
	".env.example",
] as const;

type DocFile = (typeof DOC_FILES)[number];

export const LOADERS: Record<DocFile, () => Promise<string>> = {
	"README.md": async () => (await import("@repo/README.md?raw")).default,
	"docs/conventions/structure.md": async () => (await import("@repo/docs/conventions/structure.md?raw")).default,
	"docs/conventions/command-flow.md": async () => (await import("@repo/docs/conventions/command-flow.md?raw")).default,
	"docs/conventions/naming.md": async () => (await import("@repo/docs/conventions/naming.md?raw")).default,
	"docs/conventions/imports.md": async () => (await import("@repo/docs/conventions/imports.md?raw")).default,
	"docs/conventions/adding-a-command.md": async () =>
		(await import("@repo/docs/conventions/adding-a-command.md?raw")).default,
	"docs/conventions/adding-an-event.md": async () =>
		(await import("@repo/docs/conventions/adding-an-event.md?raw")).default,
	"docs/conventions/panels.md": async () => (await import("@repo/docs/conventions/panels.md?raw")).default,
	"docs/conventions/components-v2.md": async () =>
		(await import("@repo/docs/conventions/components-v2.md?raw")).default,
	"docs/conventions/verifying.md": async () => (await import("@repo/docs/conventions/verifying.md?raw")).default,
	"docs/conventions/testing.md": async () => (await import("@repo/docs/conventions/testing.md?raw")).default,
	"docs/conventions/style.md": async () => (await import("@repo/docs/conventions/style.md?raw")).default,
	"docs/conventions/git.md": async () => (await import("@repo/docs/conventions/git.md?raw")).default,
	"docs/conventions/ci.md": async () => (await import("@repo/docs/conventions/ci.md?raw")).default,
	"docs/setup.md": async () => (await import("@repo/docs/setup.md?raw")).default,
	"docs/features.md": async () => (await import("@repo/docs/features.md?raw")).default,
	"docs/comparison.md": async () => (await import("@repo/docs/comparison.md?raw")).default,
	"docs/showcase.md": async () => (await import("@repo/docs/showcase.md?raw")).default,
	"docs/website-and-dashboard.md": async () => (await import("@repo/docs/website-and-dashboard.md?raw")).default,
	"docs/faq.md": async () => (await import("@repo/docs/faq.md?raw")).default,
	"docs/hosting.md": async () => (await import("@repo/docs/hosting.md?raw")).default,
	"docs/customising.md": async () => (await import("@repo/docs/customising.md?raw")).default,
	"docs/analytics.md": async () => (await import("@repo/docs/analytics.md?raw")).default,
	"docs/commands.md": async () => (await import("@repo/docs/commands.md?raw")).default,
	"docs/contributing.md": async () => (await import("@repo/docs/contributing.md?raw")).default,
	"docs/security.md": async () => (await import("@repo/docs/security.md?raw")).default,
	"docs/dashboard/guide.md": async () => (await import("@repo/docs/dashboard/guide.md?raw")).default,
	"docs/articles/discord-bot-code-that-works.md": async () =>
		(await import("@repo/docs/articles/discord-bot-code-that-works.md?raw")).default,
	"docs/articles/typescript-discord-bot-source-code.md": async () =>
		(await import("@repo/docs/articles/typescript-discord-bot-source-code.md?raw")).default,
	"docs/articles/discord-bot-with-a-web-dashboard.md": async () =>
		(await import("@repo/docs/articles/discord-bot-with-a-web-dashboard.md?raw")).default,
	"docs/articles/discord-ticket-bot.md": async () =>
		(await import("@repo/docs/articles/discord-ticket-bot.md?raw")).default,
	"docs/articles/discord-casino-and-economy-bot.md": async () =>
		(await import("@repo/docs/articles/discord-casino-and-economy-bot.md?raw")).default,
	"docs/articles/discord-levelling-bot.md": async () =>
		(await import("@repo/docs/articles/discord-levelling-bot.md?raw")).default,
	"docs/articles/discord-music-bot-not-working.md": async () =>
		(await import("@repo/docs/articles/discord-music-bot-not-working.md?raw")).default,
	"docs/articles/one-command-two-surfaces.md": async () =>
		(await import("@repo/docs/articles/one-command-two-surfaces.md?raw")).default,
	"docs/articles/a-negative-number-that-minted-money.md": async () =>
		(await import("@repo/docs/articles/a-negative-number-that-minted-money.md?raw")).default,
	"docs/articles/switching-features-off.md": async () =>
		(await import("@repo/docs/articles/switching-features-off.md?raw")).default,
	"docs/articles/testing-on-three-operating-systems.md": async () =>
		(await import("@repo/docs/articles/testing-on-three-operating-systems.md?raw")).default,
	".env.example": async () => (await import("@repo/.env.example?raw")).default,
};

export const DOC_GROUPS = ["run", "use", "change", "learn"] as const;
type DocGroup = (typeof DOC_GROUPS)[number];

export const GROUP_LABELS: Record<DocGroup, TranslationKey> = {
	run: "docs.groups.run",
	use: "docs.groups.use",
	change: "docs.groups.change",
	learn: "docs.groups.learn",
};

interface PageBase {
	slug: string;
	group: DocGroup;
	titleKey: TranslationKey;
	summaryKey: TranslationKey;
}

/** An article's title says what it is about by itself, and with "Discord bot docs" after it a search result cuts it. */
export function titleContext(page: DocPage): TranslationKey | null {
	return page.group === "learn" || page.slug === "compared-with-mee6-dyno-and-carl-bot" ? null : "docs.titleContext";
}

export interface MarkdownPage extends PageBase {
	kind: "markdown";
	sources: readonly {
		file: DocFile;
		sections?: readonly string[];
		/** A link to the whole file lands here, though the page shows only these sections of it. */
		home?: true;
	}[];
}

interface ConfigurationPage extends PageBase {
	kind: "configuration";
}

interface GuidesPage extends PageBase {
	kind: "guides";
}

export type DocPage = MarkdownPage | ConfigurationPage | GuidesPage;

export const DOC_PAGES: readonly DocPage[] = [
	{
		slug: "requirements",
		group: "run",
		kind: "markdown",
		titleKey: "docs.pages.requirements",
		summaryKey: "docs.pages.requirementsSummary",
		sources: [{ file: "docs/setup.md", sections: ["Requirements"] }],
	},
	{
		slug: "quick-start",
		group: "run",
		kind: "markdown",
		titleKey: "docs.pages.quickStart",
		summaryKey: "docs.pages.quickStartSummary",
		sources: [{ file: "README.md", sections: ["Quick start"] }],
	},
	{
		slug: "setup",
		group: "run",
		kind: "markdown",
		titleKey: "docs.pages.setup",
		summaryKey: "docs.pages.setupSummary",
		sources: [{ file: "docs/setup.md" }],
	},
	{
		slug: "configuration",
		group: "run",
		kind: "configuration",
		titleKey: "docs.pages.configuration",
		summaryKey: "docs.pages.configurationSummary",
	},
	{
		slug: "feature-switches",
		group: "run",
		kind: "markdown",
		titleKey: "docs.pages.featuresOff",
		summaryKey: "docs.pages.featuresOffSummary",
		sources: [{ file: "docs/features.md", sections: ["Switching features off"] }],
	},
	{
		slug: "make-it-yours",
		group: "run",
		kind: "markdown",
		titleKey: "docs.pages.customising",
		summaryKey: "docs.pages.customisingSummary",
		sources: [{ file: "docs/customising.md" }],
	},
	{
		slug: "docker",
		group: "run",
		kind: "markdown",
		titleKey: "docs.pages.docker",
		summaryKey: "docs.pages.dockerSummary",
		sources: [{ file: "docs/hosting.md" }],
	},
	{
		slug: "analytics",
		group: "run",
		kind: "markdown",
		titleKey: "docs.pages.analytics",
		summaryKey: "docs.pages.analyticsSummary",
		sources: [{ file: "docs/analytics.md" }],
	},
	{
		slug: "dashboard",
		group: "run",
		kind: "markdown",
		titleKey: "docs.pages.dashboard",
		summaryKey: "docs.pages.dashboardSummary",
		sources: [{ file: "docs/website-and-dashboard.md" }],
	},
	{
		slug: "scripts",
		group: "run",
		kind: "markdown",
		titleKey: "docs.pages.scripts",
		summaryKey: "docs.pages.scriptsSummary",
		sources: [{ file: "docs/setup.md", sections: ["The npm scripts"] }],
	},
	{
		slug: "features",
		group: "use",
		kind: "markdown",
		titleKey: "docs.pages.features",
		summaryKey: "docs.pages.featuresSummary",
		sources: [{ file: "docs/features.md", sections: ["Features"], home: true }],
	},
	{
		slug: "compared-with-mee6-dyno-and-carl-bot",
		group: "use",
		kind: "markdown",
		titleKey: "docs.pages.compared",
		summaryKey: "docs.pages.comparedSummary",
		sources: [{ file: "docs/comparison.md" }],
	},
	{
		slug: "showcase",
		group: "use",
		kind: "markdown",
		titleKey: "docs.pages.showcase",
		summaryKey: "docs.pages.showcaseSummary",
		sources: [{ file: "docs/showcase.md" }],
	},
	{
		slug: "commands",
		group: "use",
		kind: "markdown",
		titleKey: "docs.pages.commands",
		summaryKey: "docs.pages.commandsSummary",
		sources: [{ file: "docs/commands.md" }],
	},
	{
		slug: "slash-and-prefix",
		group: "use",
		kind: "markdown",
		titleKey: "docs.pages.slashAndPrefix",
		summaryKey: "docs.pages.slashAndPrefixSummary",
		sources: [{ file: "docs/features.md", sections: ["Slash and prefix", "Command categories"] }],
	},
	{
		slug: "guides",
		group: "use",
		kind: "guides",
		titleKey: "docs.pages.guides",
		summaryKey: "docs.pages.guidesSummary",
	},
	{
		slug: "faq",
		group: "use",
		kind: "markdown",
		titleKey: "docs.pages.faq",
		summaryKey: "docs.pages.faqSummary",
		sources: [{ file: "docs/faq.md", sections: ["Questions"], home: true }],
	},
	{
		slug: "troubleshooting",
		group: "use",
		kind: "markdown",
		titleKey: "docs.pages.troubleshooting",
		summaryKey: "docs.pages.troubleshootingSummary",
		sources: [{ file: "docs/faq.md", sections: ["Troubleshooting"] }],
	},
	{
		slug: "adding-a-command",
		group: "change",
		kind: "markdown",
		titleKey: "docs.pages.addingACommand",
		summaryKey: "docs.pages.addingACommandSummary",
		sources: [
			{ file: "docs/conventions/adding-a-command.md" },
			{ file: "docs/conventions/adding-an-event.md" },
			{ file: "docs/conventions/panels.md" },
			{ file: "docs/conventions/components-v2.md" },
		],
	},
	{
		slug: "codebase",
		group: "change",
		kind: "markdown",
		titleKey: "docs.pages.codebase",
		summaryKey: "docs.pages.codebaseSummary",
		sources: [
			{ file: "docs/conventions/structure.md" },
			{ file: "docs/conventions/command-flow.md" },
			{ file: "docs/conventions/naming.md" },
			{ file: "docs/conventions/imports.md" },
		],
	},
	{
		slug: "testing",
		group: "change",
		kind: "markdown",
		titleKey: "docs.pages.testing",
		summaryKey: "docs.pages.testingSummary",
		sources: [
			{ file: "docs/conventions/verifying.md" },
			{ file: "docs/conventions/testing.md" },
			{ file: "docs/conventions/style.md" },
		],
	},
	{
		slug: "ci",
		group: "change",
		kind: "markdown",
		titleKey: "docs.pages.ci",
		summaryKey: "docs.pages.ciSummary",
		sources: [{ file: "docs/conventions/git.md" }, { file: "docs/conventions/ci.md" }],
	},
	{
		slug: "contributing",
		group: "change",
		kind: "markdown",
		titleKey: "docs.pages.contributing",
		summaryKey: "docs.pages.contributingSummary",
		sources: [{ file: "docs/contributing.md" }],
	},
	{
		slug: "dashboard-development",
		group: "change",
		kind: "markdown",
		titleKey: "docs.pages.dashboardDevelopment",
		summaryKey: "docs.pages.dashboardDevelopmentSummary",
		sources: [{ file: "docs/dashboard/guide.md" }],
	},
	{
		slug: "security",
		group: "change",
		kind: "markdown",
		titleKey: "docs.pages.security",
		summaryKey: "docs.pages.securitySummary",
		sources: [{ file: "docs/security.md" }],
	},
	{
		slug: "discord-bot-code-that-works",
		group: "learn",
		kind: "markdown",
		titleKey: "docs.pages.workingCode",
		summaryKey: "docs.pages.workingCodeSummary",
		sources: [{ file: "docs/articles/discord-bot-code-that-works.md" }],
	},
	{
		slug: "typescript-discord-bot-source-code",
		group: "learn",
		kind: "markdown",
		titleKey: "docs.pages.buildOn",
		summaryKey: "docs.pages.buildOnSummary",
		sources: [{ file: "docs/articles/typescript-discord-bot-source-code.md" }],
	},
	{
		slug: "discord-bot-with-a-web-dashboard",
		group: "learn",
		kind: "markdown",
		titleKey: "docs.pages.webDashboard",
		summaryKey: "docs.pages.webDashboardSummary",
		sources: [{ file: "docs/articles/discord-bot-with-a-web-dashboard.md" }],
	},
	{
		slug: "discord-ticket-bot",
		group: "learn",
		kind: "markdown",
		titleKey: "docs.pages.ticketBot",
		summaryKey: "docs.pages.ticketBotSummary",
		sources: [{ file: "docs/articles/discord-ticket-bot.md" }],
	},
	{
		slug: "discord-casino-and-economy-bot",
		group: "learn",
		kind: "markdown",
		titleKey: "docs.pages.economyBot",
		summaryKey: "docs.pages.economyBotSummary",
		sources: [{ file: "docs/articles/discord-casino-and-economy-bot.md" }],
	},
	{
		slug: "discord-levelling-bot",
		group: "learn",
		kind: "markdown",
		titleKey: "docs.pages.levellingBot",
		summaryKey: "docs.pages.levellingBotSummary",
		sources: [{ file: "docs/articles/discord-levelling-bot.md" }],
	},
	{
		slug: "discord-music-bot-not-working",
		group: "learn",
		kind: "markdown",
		titleKey: "docs.pages.musicFix",
		summaryKey: "docs.pages.musicFixSummary",
		sources: [{ file: "docs/articles/discord-music-bot-not-working.md" }],
	},
	{
		slug: "one-command-two-surfaces",
		group: "learn",
		kind: "markdown",
		titleKey: "docs.pages.oneCommand",
		summaryKey: "docs.pages.oneCommandSummary",
		sources: [{ file: "docs/articles/one-command-two-surfaces.md" }],
	},
	{
		slug: "a-negative-number-that-minted-money",
		group: "learn",
		kind: "markdown",
		titleKey: "docs.pages.negativeNumber",
		summaryKey: "docs.pages.negativeNumberSummary",
		sources: [{ file: "docs/articles/a-negative-number-that-minted-money.md" }],
	},
	{
		slug: "switching-features-off",
		group: "learn",
		kind: "markdown",
		titleKey: "docs.pages.featureSwitch",
		summaryKey: "docs.pages.featureSwitchSummary",
		sources: [{ file: "docs/articles/switching-features-off.md" }],
	},
	{
		slug: "testing-on-three-operating-systems",
		group: "learn",
		kind: "markdown",
		titleKey: "docs.pages.threeSystems",
		summaryKey: "docs.pages.threeSystemsSummary",
		sources: [{ file: "docs/articles/testing-on-three-operating-systems.md" }],
	},
];

export function docPage(slug: string | undefined): DocPage | undefined {
	return DOC_PAGES.find((page) => page.slug === slug);
}

export const PAGES_BY_FILE: Readonly<Record<string, string>> = Object.fromEntries(
	DOC_PAGES.flatMap((page) =>
		page.kind === "markdown"
			? page.sources
					.filter((source) => source.sections === undefined || source.home === true)
					.map((source) => [source.file, page.slug])
			: [],
	),
);

export const PAGES_BY_SECTION: Readonly<Record<string, string>> = Object.fromEntries(
	DOC_PAGES.flatMap((page) =>
		page.kind === "markdown"
			? page.sources.flatMap((source) =>
					(source.sections ?? []).map((name) => [`${source.file}#${headingName(name)}`, page.slug]),
				)
			: [],
	),
);

/** Every heading inside a section a page shows, so a link to one lands on that page rather than in the source browser. */
export async function pagesByHeading(
	load: (file: DocFile) => Promise<string> = (file) => LOADERS[file](),
): Promise<Record<string, string>> {
	const found = await Promise.all(
		DOC_PAGES.flatMap((page) =>
			page.kind === "markdown"
				? page.sources.map(async (source) => {
						if (source.sections === undefined) return [];
						const shown = sectionsOf(await load(source.file), source.sections);
						return shown.flatMap((section) =>
							section === null
								? []
								: headingTexts(withoutMarkup(section)).map(
										(text) => [`${source.file}#${headingName(inlineText(text))}`, page.slug] as const,
									),
						);
					})
				: [],
		),
	);
	return Object.fromEntries(found.flat());
}

export async function sourcesOf(
	page: MarkdownPage,
	load: (file: DocFile) => Promise<string> = (file) => LOADERS[file](),
): Promise<MarkdownSource[]> {
	return Promise.all(
		page.sources.map(async (source) => {
			const markdown = await load(source.file);
			const sections = source.sections;
			// A file shown alone takes the page's title; beside others, its own title says where it starts.
			if (sections === undefined) return { file: source.file, markdown, dropTitle: page.sources.length === 1 };

			const found = sectionsOf(markdown, sections).filter((section): section is string => section !== null);
			return { file: source.file, markdown: found.join("\n\n"), dropTitle: sections.length === 1 };
		}),
	);
}
