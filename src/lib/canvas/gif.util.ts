import { setImmediate as nextTurn } from "node:timers/promises";
import { type SKRSContext2D } from "@napi-rs/canvas";
import { GIFEncoder, type Palette, quantize } from "gifenc";
import { createCanvas } from "@lib/canvas/native.util";

/** Animations for the casino: frames drawn on one canvas and written as a GIF that plays once. */

export interface AnimationFrame {
	/** Draws the whole frame; the canvas is not cleared in between. */
	draw(ctx: SKRSContext2D): void;
	delay: number;
}

/** The last palette slot is kept for "unchanged", so a frame only carries the pixels that moved. */
export const TRANSPARENT = 255;

/** One number a pixel, over a plain buffer rather than the canvas's own array, which belongs to another realm. */
function pixelsOf(ctx: SKRSContext2D, width: number, height: number): Uint32Array {
	const { data } = ctx.getImageData(0, 0, width, height);

	return new Uint32Array(data.buffer, data.byteOffset, data.byteLength / 4);
}

/**
 * Turns each frame into palette slots, marking a pixel that looks as it did in the frame before as `TRANSPARENT`.
 * The nearest slot is remembered to five bits a channel, for every frame of one animation.
 */
export function frameIndexer(palette: Palette): (pixels: Uint32Array) => Uint8Array {
	const slots = new Int16Array(1 << 15).fill(-1);
	let before: Uint32Array | null = null;
	let shown = new Uint8Array(0);

	const slotOf = (pixel: number): number => {
		const red = pixel & 0xff;
		const green = (pixel >> 8) & 0xff;
		const blue = (pixel >> 16) & 0xff;
		const key = ((red >> 3) << 10) | ((green >> 3) << 5) | (blue >> 3);
		const known = slots[key]!;
		if (known !== -1) return known;

		let slot = 0;
		let least = Infinity;
		for (const [index, [r = 0, g = 0, b = 0]] of palette.entries()) {
			const distance = (r - red) ** 2 + (g - green) ** 2 + (b - blue) ** 2;
			if (distance < least) {
				least = distance;
				slot = index;
			}
		}
		slots[key] = slot;
		return slot;
	};

	return (pixels) => {
		const out = new Uint8Array(pixels.length).fill(TRANSPARENT);
		if (before === null) shown = new Uint8Array(pixels.length).fill(TRANSPARENT);

		for (let index = 0; index < pixels.length; index += 1) {
			const pixel = pixels[index]!;
			if (before !== null && pixel === before[index]) continue;

			const slot = slotOf(pixel);
			if (slot !== shown[index]) {
				out[index] = slot;
				shown[index] = slot;
			}
		}
		before = pixels;
		return out;
	};
}

/**
 * One palette for every frame, sampled from the first and last, which between them hold every colour drawn. Other work
 * gets a turn between frames: all of them at once held up every server's commands, and the music, for the whole spin.
 */
export async function encodeAnimation(
	width: number,
	height: number,
	frames: readonly AnimationFrame[],
): Promise<Buffer> {
	const [opening] = frames;
	const closing = frames.at(-1);
	if (opening === undefined || closing === undefined) throw new Error("An animation needs at least one frame");

	const ctx = createCanvas(width, height).getContext("2d");
	const sample = new Uint32Array(width * height * 2);
	opening.draw(ctx);
	sample.set(pixelsOf(ctx, width, height));
	closing.draw(ctx);
	sample.set(pixelsOf(ctx, width, height), width * height);

	const colours = quantize(new Uint8Array(sample.buffer), TRANSPARENT);
	const palette = [...colours];
	while (palette.length <= TRANSPARENT) palette.push([0, 0, 0]);

	const gif = GIFEncoder();
	const indexed = frameIndexer(colours);

	for (const [index, frame] of frames.entries()) {
		await nextTurn();
		frame.draw(ctx);

		gif.writeFrame(indexed(pixelsOf(ctx, width, height)), width, height, {
			...(index === 0 ? { palette } : {}),
			delay: frame.delay,
			repeat: -1,
			transparent: index > 0,
			transparentIndex: TRANSPARENT,
			dispose: 1,
		});
	}

	gif.finish();

	return Buffer.from(gif.bytes());
}
