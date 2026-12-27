/**
 * Telling a covered camera from a real clip. A covered webcam still sends
 * frames, all of them near black; real clips, even in a dim room, have a good
 * part of the picture well above that (30% or more in the clips this was set on).
 */

/** Brightness (0 to 255) above which a pixel counts as lit. Video black can decode as 16, and sensors add noise. */
const LIT = 32;
/** A frame with less than this share of lit pixels is black. */
const MIN_LIT_SHARE = 0.02;

/** Whether an RGBA picture is (nearly) all black. */
export function isBlackFrame(rgba: ArrayLike<number>): boolean {
  const pixels = Math.floor(rgba.length / 4);
  let lit = 0;
  for (let i = 0; i < pixels * 4; i += 4) {
    if (0.2126 * rgba[i] + 0.7152 * rgba[i + 1] + 0.0722 * rgba[i + 2] > LIT) lit++;
  }
  return pixels > 0 && lit < pixels * MIN_LIT_SHARE;
}

/** Where to look in a clip: `n` times (seconds) spread evenly, away from both ends. */
export const sampleTimes = (durationMs: number, n = 5) => Array.from({ length: n }, (_, i) => (Math.max(0, durationMs) * (i + 0.5)) / n / 1000);
