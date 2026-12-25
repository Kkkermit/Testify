import { screen } from "@testing-library/react";
import { CasesPage } from "@/features/cases/CasesPage";
import { expectNoViolations } from "@/test/axe";
import { renderWithProviders } from "@/test/renderWithProviders";

const GUILD = "900000000000000001";

function renderPage(): ReturnType<typeof renderWithProviders> {
	return renderWithProviders(<CasesPage />, { route: `/guilds/${GUILD}/cases`, path: "/guilds/:guildId/cases" });
}

describe("the cases page", () => {
	it("shows a warning from before cases, unnumbered", async () => {
		renderPage();

		expect(await screen.findByText("Earlier warning")).toBeInTheDocument();
	});

	it("has no automatically detectable accessibility violations", async () => {
		const { container } = renderPage();
		await screen.findByText("Case 2");

		await expectNoViolations(container);
	});
});
