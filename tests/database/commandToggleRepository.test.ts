import { CommandToggleConfig } from "@database/models/commandToggles.schema";
import { GuildPrefix } from "@database/models/prefix.schema";
import { disabledInGuild, setDisabled } from "@database/repositories/commandToggleRepository";
import {
	clearPrefixCache,
	getPrefixConfig,
	setPrefix,
	setPrefixEnabled,
} from "@database/repositories/prefixRepository";

const GUILD = "900000000000000001";

/** A write the database stores as soon as it is asked, whose answer arrives only when `answer` is called. */
function heldWrite(store: (update: Record<string, Record<string, unknown>>) => void): {
	answer: () => void;
	mock: (filter: unknown, update: Record<string, Record<string, unknown>>) => unknown;
} {
	let answer = (): void => undefined;
	const answered = new Promise<null>((resolve) => (answer = () => resolve(null)));
	return {
		answer: () => answer(),
		mock: (_filter, update) => {
			store(update);
			const exec = (): Promise<null> => answered;
			return { exec, lean: () => ({ exec }) };
		},
	};
}

function readsBack<T>(row: () => T): () => unknown {
	return () => ({ lean: () => ({ exec: () => Promise.resolve(row()) }) });
}

afterEach(() => {
	jest.restoreAllMocks();
	clearPrefixCache();
});

/** Two saves answered in the other order from the one they were stored in, and the first one's answer stayed cached. */
describe("a cached setting written twice at once", () => {
	it("is read back as the database holds it, not as the save that answered last", async () => {
		let disabled: unknown = [];
		const first = heldWrite((update) => (disabled = update.$set?.disabled));
		const second = heldWrite((update) => (disabled = update.$set?.disabled));
		jest
			.spyOn(CommandToggleConfig, "findOneAndUpdate")
			.mockImplementationOnce(first.mock as never)
			.mockImplementationOnce(second.mock as never);
		jest.spyOn(CommandToggleConfig, "findOne").mockImplementation(readsBack(() => ({ disabled })) as never);

		const saving = setDisabled(GUILD, ["ban"], null);
		const resaving = setDisabled(GUILD, ["ban", "kick"], null);
		second.answer();
		await resaving;
		first.answer();
		await saving;

		expect(await disabledInGuild(GUILD)).toEqual(["ban", "kick"]);
	});

	it("keeps the prefix and its switch as the database holds them", async () => {
		const row: { prefix?: string; isEnabled?: boolean } = {};
		const prefixWrite = heldWrite((update) => Object.assign(row, update.$set));
		const switchWrite = heldWrite((update) => Object.assign(row, update.$set));
		jest
			.spyOn(GuildPrefix, "findOneAndUpdate")
			.mockImplementationOnce(prefixWrite.mock as never)
			.mockImplementationOnce(switchWrite.mock as never);
		jest.spyOn(GuildPrefix, "findOne").mockImplementation(readsBack(() => ({ ...row })) as never);

		const prefixing = setPrefix(GUILD, "!");
		const switching = setPrefixEnabled(GUILD, false);
		switchWrite.answer();
		await switching;
		prefixWrite.answer();
		await prefixing;

		expect(await getPrefixConfig(GUILD)).toEqual({ prefix: "!", isEnabled: false });
	});
});
