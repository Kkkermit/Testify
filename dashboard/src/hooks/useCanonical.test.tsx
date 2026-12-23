import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Link } from "react-router";
import { useCanonical } from "@/hooks/useCanonical";
import { renderWithProviders } from "@/test/renderWithProviders";

function Page(): React.JSX.Element {
	useCanonical();
	return <Link to="/docs/faq">FAQ</Link>;
}

it("keeps the canonical link on the page it was written for, and drops it on the next", async () => {
	const link = document.createElement("link");
	link.rel = "canonical";
	document.head.append(link);
	renderWithProviders(<Page />, { path: "/docs/:slug", route: "/docs/setup" });
	expect(link).toBeInTheDocument();

	await userEvent.click(screen.getByRole("link", { name: "FAQ" }));
	expect(link).not.toBeInTheDocument();
});
