export interface CountingPanelState {
	channelId: string | null;
	count: number;
	goal: number;
	canPost: boolean;
	note?: string;
}

export interface PrefixPanelState {
	prefix: string;
	isEnabled: boolean;
	note?: string;
}

export interface VerifyConfig {
	channelId: string | null;
	roleId: string | null;
	messageId: string | null;
	message: string;
	verifiedCount: number;
}

export interface VoiceStatsPanelState {
	memberChannelId: string | null;
	botChannelId: string | null;
	/** Chosen channels the bot may not rename, so their counts would never move. */
	stuck?: string[];
	note?: string;
}
