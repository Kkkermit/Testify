import { ChannelType, Collection, type Guild, PermissionFlagsBits, PermissionsBitField } from "discord.js";
import { landingChannel } from "@lib/honeypot/honeypotInvite.util";

const everyone = {};
const ME = {};

function channel(id: string, rawPosition: number, options: { hidden?: boolean; closed?: boolean } = {}) {
	return {
		id,
		rawPosition,
		type: ChannelType.GuildText,
		permissionsFor: (who: unknown) =>
			new PermissionsBitField([
				...(who === everyone && options.hidden === true ? [] : [PermissionFlagsBits.ViewChannel]),
				...(who === ME && options.closed !== true ? [PermissionFlagsBits.CreateInstantInvite] : []),
			]),
	};
}

function guildOf(channels: ReturnType<typeof channel>[], named: { rules?: string; system?: string } = {}): Guild {
	const find = (id?: string) => channels.find((each) => each.id === id) ?? null;
	return {
		rulesChannel: find(named.rules),
		systemChannel: find(named.system),
		channels: { cache: new Collection(channels.map((each) => [each.id, each])) },
		roles: { everyone },
		members: { me: ME },
	} as unknown as Guild;
}

describe("landingChannel", () => {
	const lobby = channel("lobby", 1);
	const rules = channel("rules", 5);

	it("sends people back to the rules, then the system channel, then the first one everybody can see", () => {
		expect(landingChannel(guildOf([lobby, rules], { rules: "rules" }), null)?.id).toBe("rules");
		expect(landingChannel(guildOf([lobby, rules], { system: "rules" }), null)?.id).toBe("rules");
		expect(landingChannel(guildOf([rules, lobby]), null)?.id).toBe("lobby");
	});

	/** An invite into the trap would invite people to be removed again. */
	it("never picks the trap, a channel members cannot see, or one it may not invite to", () => {
		expect(landingChannel(guildOf([lobby, rules]), "lobby")?.id).toBe("rules");
		expect(landingChannel(guildOf([channel("staff", 0, { hidden: true }), lobby]), null)?.id).toBe("lobby");
		expect(landingChannel(guildOf([channel("closed", 0, { closed: true })]), null)).toBeNull();
	});
});
