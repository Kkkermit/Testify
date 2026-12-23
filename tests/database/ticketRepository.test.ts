import { disableTickets, getTicketSetup, saveTicketSetup } from "@database/repositories/ticketRepository";
import { describeWithMongo } from "@tests/helpers/mongo";

const GUILD = "900000000000000001";
const SETUP = {
	channelId: "400000000000000001",
	categoryId: "400000000000000002",
	transcriptChannelId: "400000000000000003",
	handlerRoleId: "300000000000000001",
	everyoneRoleId: GUILD,
	description: "Ask away",
	buttonLabel: "Ask",
	buttonEmoji: "🎫",
	messageId: null,
	enabled: true,
};

describeWithMongo("ticketRepository", () => {
	it("keeps the set-up when tickets are turned off, so the ones still open can be closed", async () => {
		await saveTicketSetup(GUILD, SETUP);

		expect(await disableTickets(GUILD)).toBe(true);
		expect(await disableTickets(GUILD)).toBe(false);
		expect(await getTicketSetup(GUILD)).toBeNull();
		expect(await getTicketSetup(GUILD, { evenIfOff: true })).toMatchObject({ ...SETUP, enabled: false });

		await saveTicketSetup(GUILD, SETUP);
		expect(await getTicketSetup(GUILD)).toMatchObject(SETUP);
	});
});
