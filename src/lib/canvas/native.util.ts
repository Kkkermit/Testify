import { createRequire } from "node:module";
import type * as Native from "@napi-rs/canvas";

/** The drawing library, loaded at the first card: it and its fonts take about 35 MB that a quiet bot never needs. */

const load = createRequire(__filename);

const native = (): typeof Native => load("@napi-rs/canvas") as typeof Native;

export const createCanvas = (width: number, height: number): Native.Canvas => native().createCanvas(width, height);

export const loadImage = (bytes: Buffer): Promise<Native.Image> => native().loadImage(bytes);

export const globalFonts = (): typeof Native.GlobalFonts => native().GlobalFonts;

/** The same pixels as the default in about a fifth of its time, all of which stops everything else, for a slightly larger file. */
export function pngOf(canvas: Native.Canvas): Buffer {
	return canvas.toBuffer("image/png", { compressionLevel: 3, filters: native().PngFilter.Sub });
}
