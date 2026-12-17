import { lookup as dnsLookup, type LookupAddress } from "node:dns";
import { get } from "node:https";
import { BlockList, isIP, type LookupFunction } from "node:net";
import { Readable } from "node:stream";

/**
 * Addresses a request from somebody else's address must never reach: this host, its network, the cloud metadata
 * service, and ranges that are not on the public internet at all.
 */
const NOT_PUBLIC = new BlockList();
for (const [network, prefix] of [
	["0.0.0.0", 8],
	["10.0.0.0", 8],
	["100.64.0.0", 10],
	["127.0.0.0", 8],
	["169.254.0.0", 16],
	["172.16.0.0", 12],
	["192.0.0.0", 24],
	["192.0.2.0", 24],
	["192.88.99.0", 24],
	["192.168.0.0", 16],
	["198.18.0.0", 15],
	["198.51.100.0", 24],
	["203.0.113.0", 24],
	["224.0.0.0", 3],
] as const) {
	NOT_PUBLIC.addSubnet(network, prefix, "ipv4");
}
for (const [network, prefix] of [
	["::", 128],
	["::1", 128],
	// NAT64 can name any IPv4 address; one written as IPv6 (`::ffff:a.b.c.d`) is already judged by the ranges above.
	["64:ff9b::", 96],
	["64:ff9b:1::", 48],
	["100::", 64],
	["2001::", 23],
	["2001:db8::", 32],
	["2002::", 16],
	["fc00::", 7],
	["fe80::", 10],
	["ff00::", 8],
] as const) {
	NOT_PUBLIC.addSubnet(network, prefix, "ipv6");
}

export function isPublicAddress(address: string): boolean {
	const family = isIP(address);
	if (family === 0) return false;
	return !NOT_PUBLIC.check(address, family === 4 ? "ipv4" : "ipv6");
}

export class NotPublicAddress extends Error {
	constructor(readonly host: string) {
		super("That address is not on the public internet.");
		this.name = "NotPublicAddress";
	}
}

/**
 * The resolver the connection itself uses, so a name cannot pass a check and then resolve somewhere else when the
 * socket opens. Every address a name has must be public, not only the first.
 */
export const publicOnlyLookup: LookupFunction = (hostname, options, callback) => {
	dnsLookup(hostname, { ...options, all: true }, (error, addresses: LookupAddress[]) => {
		if (error !== null) {
			callback(error, "", 0);
			return;
		}
		if (addresses.length === 0 || !addresses.every(({ address }) => isPublicAddress(address))) {
			callback(Object.assign(new NotPublicAddress(hostname), { code: "ENOTPUBLIC" }), "", 0);
			return;
		}
		if (options.all === true) {
			(callback as unknown as (error: null, addresses: LookupAddress[]) => void)(null, addresses);
			return;
		}
		const [first] = addresses;
		callback(null, first?.address ?? "", first?.family ?? 0);
	});
};

/** No body, by HTTP's rules, so a Response would refuse one. */
const EMPTY_STATUSES = new Set([204, 205, 304]);

/**
 * A GET of an https address somebody else chose, which only ever connects to a public address and follows no
 * redirect: a 3xx comes back as itself. The timeout covers reading the body too.
 */
export async function getPublicHttps(url: string, timeoutMs: number): Promise<Response> {
	const target = new URL(url);
	if (target.protocol !== "https:") throw new NotPublicAddress(target.hostname);

	// An address written as digits never reaches the resolver, so it is judged here.
	const literal = target.hostname.replace(/^\[(.*)\]$/, "$1");
	if (isIP(literal) !== 0 && !isPublicAddress(literal)) throw new NotPublicAddress(literal);

	return new Promise<Response>((resolve, reject) => {
		const request = get(target, { lookup: publicOnlyLookup, signal: AbortSignal.timeout(timeoutMs) }, (message) => {
			const status = message.statusCode ?? 0;
			const headers = new Headers();
			const length = message.headers["content-length"];
			if (length !== undefined) headers.set("content-length", length);

			if (status < 200 || status > 299 || EMPTY_STATUSES.has(status)) {
				message.destroy();
				resolve(new Response(null, { status: status >= 200 && status <= 599 ? status : 502, headers }));
				return;
			}
			resolve(new Response(Readable.toWeb(message) as ReadableStream<Uint8Array>, { status, headers }));
		});
		request.on("error", reject);
	});
}
