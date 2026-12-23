import { Events } from "discord.js";
import { defineEvent } from "@core/event";
import { followListeners } from "@lib/music";

export default defineEvent({
	name: Events.VoiceStateUpdate,
	run(_client, _before, after) {
		followListeners(after.guild);
	},
});
