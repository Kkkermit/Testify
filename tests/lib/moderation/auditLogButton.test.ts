import auditLog from "@buttons/auditLog";
import { disableAuditLog, getAuditLogConfig, setAuditLogConfig } from "@database/repositories/auditLogRepository";

jest.mock("@database/repositories/auditLogRepository", () => ({
	disableAuditLog: jest.fn(() => Promise.resolve()),
	getAuditLogConfig: jest.fn(() => Promise.resolve({ channelId: "500000000000000005", enabledLogs: ["all"] })),
	setAuditLogConfig: jest.fn(() => Promise.resolve()),
}));

const OWNER = "100000000000000001";

function pressed(manager: boolean) {
	return {
		guild: { id: "900000000000000001" },
		user: { id: OWNER },
		memberPermissions: { has: () => manager },
		isMessageComponent: () => true,
		update: jest.fn(() => Promise.resolve()),
	};
}

beforeEach(() => {
	jest.clearAllMocks();
});

describe("the audit logging panel", () => {
	/** The panel outlives the permission it was opened with, and switching the log off is what a demoted moderator wants. */
	it("refuses somebody who has lost Manage Server since opening it, and changes nothing", async () => {
		const interaction = pressed(false);

		await expect(
			auditLog.run(interaction as never, { client: {} as never, action: "off", args: [OWNER] }),
		).rejects.toThrow(/Manage Server/);

		expect(disableAuditLog).not.toHaveBeenCalled();
		expect(setAuditLogConfig).not.toHaveBeenCalled();
		expect(getAuditLogConfig).not.toHaveBeenCalled();
		expect(interaction.update).not.toHaveBeenCalled();
	});

	it("still lets a manager switch it off", async () => {
		await auditLog.run(pressed(true) as never, { client: {} as never, action: "off", args: [OWNER] });

		expect(disableAuditLog).toHaveBeenCalledWith("900000000000000001");
	});
});
