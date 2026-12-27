import { type Giveaway as LiveGiveaway, GiveawaysManager } from "discord-giveaways";
import { MINUTE_MS } from "@config/constants";
import { type TestifyClient } from "@core/client";
import { Giveaway, type GiveawayRecord } from "@database/models/giveaway.schema";

declare module "discord-giveaways" {
	// Its timer's round, which the package leaves out of its types.
	interface GiveawaysManager {
		_checkGiveaway(): void;
	}
}

const ASK_AGAIN_MS = 5 * MINUTE_MS;

/** Mongo-backed persistence for `discord-giveaways`. */
class MongoGiveawaysManager extends GiveawaysManager {
	readonly #askAgainAt = new WeakMap<LiveGiveaway, number>();

	/** The package asks for a giveaway Discord refuses on every 15 second round, for ever, so those sit most rounds out. */
	override _checkGiveaway(): void {
		const skipped = this.giveaways.filter((giveaway) => !giveaway.ended && !this.#mayAsk(giveaway));
		this.giveaways = this.giveaways.filter((giveaway) => !skipped.includes(giveaway));
		super._checkGiveaway();
		this.giveaways = [...this.giveaways, ...skipped];
	}

	#mayAsk(giveaway: LiveGiveaway): boolean {
		if (!this.client.guilds.cache.has(giveaway.guildId)) return false;
		// The package holds the message until Discord refuses it, so one still held needs no asking.
		if (giveaway.message) return true;

		if (Date.now() < (this.#askAgainAt.get(giveaway) ?? 0)) return false;
		this.#askAgainAt.set(giveaway, Date.now() + ASK_AGAIN_MS);
		return true;
	}

	// The bundled `.d.ts` types this as `Giveaway` instances, but it returns stored data, as the package's JSDoc says.
	protected override async getAllGiveaways(): Promise<LiveGiveaway[]> {
		return (await Giveaway.find().lean<GiveawayRecord[]>().exec()) as unknown as LiveGiveaway[];
	}

	protected override async saveGiveaway(_messageId: string, data: unknown): Promise<boolean> {
		await Giveaway.create(data as GiveawayRecord);
		return true;
	}

	protected override async editGiveaway(messageId: string, data: unknown): Promise<boolean> {
		await Giveaway.updateOne({ messageId }, data as GiveawayRecord).exec();
		return true;
	}

	protected override async deleteGiveaway(messageId: string): Promise<boolean> {
		await Giveaway.deleteOne({ messageId }).exec();
		return true;
	}
}

let manager: GiveawaysManager | undefined;

export function giveaways(client: TestifyClient): GiveawaysManager {
	manager ??= new MongoGiveawaysManager(client, {
		default: { botsCanWin: false, embedColor: "#5865f2", embedColorEnd: "#2f3136", reaction: "🎉" },
	});
	return manager;
}

/** The manager writes a giveaway back whole from memory on its next edit, so an erased person has to leave memory too. */
export function forgetInGiveaways(userId: string, replacement: string): void {
	const mention = `<@${userId}>`;

	for (const giveaway of manager?.giveaways ?? []) {
		if (giveaway.options.hostedBy === mention) {
			delete giveaway.options.hostedBy;
			delete giveaway.hostedBy;
		}
		giveaway.winnerIds = giveaway.winnerIds.map((id) => (id === userId ? replacement : id));
	}
}
