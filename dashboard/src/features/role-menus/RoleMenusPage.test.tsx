import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { RoleMenusPage } from "@/features/role-menus/RoleMenusPage";
import { expectNoViolations } from "@/test/axe";
import { roleMenuList } from "@/test/fixtures/community";
import { renderWithProviders } from "@/test/renderWithProviders";
import { server } from "@/test/setup";

const GUILD = "900000000000000001";

function renderPage(): ReturnType<typeof renderWithProviders> {
	return renderWithProviders(<RoleMenusPage />, {
		route: `/guilds/${GUILD}/role-menus`,
		path: "/guilds/:guildId/role-menus",
	});
}

describe("the role menus page", () => {
	/** Offering an admin role on a self-assign menu would let anybody moderate the server. */
	it("greys out a role that administers, and says why", async () => {
		renderPage();

		const admin = await screen.findByRole("checkbox", { name: /Admin/ });
		expect(admin).toBeDisabled();
		expect(screen.getByText("above Testify")).toBeInTheDocument();
	});

	/** The post follows the change; a refusal says so beside the form rather than failing silently. */
	it("says when a change could not reach the post", async () => {
		server.use(
			http.put(`/api/guilds/${GUILD}/role-menus/:menuId`, () =>
				HttpResponse.json(
					{ error: { code: "bad_request", message: "Saved, but the post was not updated." } },
					{ status: 400 },
				),
			),
		);
		renderPage();

		await userEvent.click(await screen.findByRole("button", { name: "Edit" }));
		// The form is a phone's screen and a half below the list, so a press that left focus here seemed to do nothing.
		expect(screen.getByLabelText("Title")).toHaveFocus();
		await userEvent.click(screen.getByRole("button", { name: "Save changes" }));

		expect(await screen.findByText("Saved, but the post was not updated.")).toBeInTheDocument();
	});

	it("keeps a half-written new menu while another is edited", async () => {
		renderPage();
		await userEvent.type(await screen.findByLabelText("Title"), "Pronouns");

		await userEvent.click(screen.getByRole("button", { name: "Edit" }));
		expect(screen.getByLabelText("Title")).toHaveValue("Pick your pings");
		await userEvent.click(screen.getByRole("button", { name: "Cancel" }));

		expect(screen.getByLabelText("Title")).toHaveValue("Pronouns");
		expect(screen.getByRole("combobox", { name: /Posted in/ })).toHaveFocus();
	});

	/** Without the roles every role on every menu was drawn as deleted, so a failed read looked like a broken server. */
	it("offers a retry when the server's roles cannot be read", async () => {
		server.use(
			http.get(`/api/guilds/${GUILD}/roles`, () =>
				HttpResponse.json({ error: { code: "internal", message: "boom" } }, { status: 500 }),
			),
		);
		renderPage();

		expect(await screen.findByRole("button", { name: /try again/i })).toBeInTheDocument();
		expect(screen.queryByText(/deleted role/i)).toBeNull();
	});

	it("stops offering a new menu at the limit", async () => {
		server.use(http.get(`/api/guilds/${GUILD}/role-menus`, () => HttpResponse.json({ ...roleMenuList, limit: 1 })));
		renderPage();

		expect(await screen.findByText(/as many menus as a server can have/)).toBeInTheDocument();
		expect(screen.queryByRole("button", { name: /Make menu/ })).toBeNull();
	});

	it("has no automatically detectable violations", async () => {
		const { container } = renderPage();
		await screen.findByRole("heading", { name: "Pick your pings" });

		await expectNoViolations(container);
	});
});
