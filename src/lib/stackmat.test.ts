import { describe, expect, test } from "bun:test";
import { StackmatDecoder, encodePacket, parsePacket, readMat, type MatReading, type StackmatPacket, type StackmatStatus } from "./stackmat";

/** A packet stream as a sound card would record it: serial bits, AC coupled, with noise. */
function signal(packets: number[][], { rate = 44100, invert = false, gapBits = 15, noise = 0.02, amp = 0.6 } = {}) {
  const bitLen = rate / 1200;
  const bits: number[] = [];
  const idle = (n: number) => bits.push(...Array(n).fill(1));
  idle(40);
  for (const p of packets) {
    for (const byte of p) {
      bits.push(0);
      for (let i = 0; i < 8; i++) bits.push((byte >> i) & 1);
      bits.push(1);
    }
    idle(gapBits);
  }
  idle(40);
  const out = new Float32Array(Math.ceil(bits.length * bitLen));
  // One-pole high-pass at 20 Hz, like the capacitor on a mic input.
  const rc = 1 / (2 * Math.PI * 20);
  const alpha = rc / (rc + 1 / rate);
  let prevIn = 0;
  let prevOut = 0;
  let seed = 1;
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
  for (let i = 0; i < out.length; i++) {
    const bit = bits[Math.floor(i / bitLen)];
    const x = (bit ^ (invert ? 1 : 0) ? amp : -amp);
    prevOut = alpha * (prevOut + x - prevIn);
    prevIn = x;
    out[i] = prevOut + noise * rand();
  }
  return out;
}

function decode(samples: Float32Array, rate = 44100) {
  const got: StackmatPacket[] = [];
  const d = new StackmatDecoder(rate, (p) => got.push(p));
  // Feed it in chunks like an audio worklet does.
  for (let i = 0; i < samples.length; i += 1024) d.push(samples.subarray(i, i + 1024));
  return got;
}

describe("parsePacket", () => {
  test("gen 3 (thousandths) and gen 2 (hundredths)", () => {
    expect(parsePacket(encodePacket(" ", 83456))).toEqual({ status: " ", ms: 83456 });
    expect(parsePacket(encodePacket("S", 9870, 5))).toEqual({ status: "S", ms: 9870 });
  });

  test("rejects a bad checksum, keeps the time of an unknown status", () => {
    const bytes = encodePacket("S", 12345);
    bytes[7]++;
    expect(parsePacket(bytes)).toBeNull();
    expect(parsePacket(encodePacket("S", 12345).map((b, i) => (i === 0 ? 0x5a : b)))).toEqual({ status: "?", ms: 12345 });
  });
});

describe("StackmatDecoder", () => {
  const packets = [encodePacket("I", 0), encodePacket("C", 0), encodePacket("A", 0), encodePacket(" ", 120), encodePacket(" ", 230), encodePacket("S", 11234)];
  const expected: StackmatPacket[] = [
    { status: "I", ms: 0 },
    { status: "C", ms: 0 },
    { status: "A", ms: 0 },
    { status: " ", ms: 120 },
    { status: " ", ms: 230 },
    { status: "S", ms: 11234 },
  ];

  for (const invert of [false, true]) {
    for (const rate of [44100, 48000]) {
      test(`${invert ? "inverted" : "upright"} at ${rate} Hz`, () => {
        expect(decode(signal(packets, { rate, invert }), rate)).toEqual(expected);
      });
    }
  }

  test("back to back packets with no gap", () => {
    expect(decode(signal(packets, { gapBits: 0 }))).toEqual(expected);
  });

  test("gen 2 packets", () => {
    expect(decode(signal([encodePacket("S", 9870, 5)]))).toEqual([{ status: "S", ms: 9870 }]);
  });

  test("a quiet, noisy line", () => {
    expect(decode(signal(packets, { amp: 0.05, noise: 0.008 }))).toEqual(expected);
  });

  test("silence and noise give nothing", () => {
    const noise = new Float32Array(44100).map((_, i) => Math.sin(i * 12.9898) * 0.003);
    expect(decode(noise)).toEqual([]);
  });
});

describe("readMat", () => {
  /** Play packets 100 ms apart; returns the solves recorded and how many times the clock started. */
  function play(packets: [StackmatStatus, number][]) {
    let reading: MatReading | null = null;
    let running = false;
    let starts = 0;
    const solves: number[] = [];
    packets.forEach(([status, ms], i) => {
      const r = readMat(reading, { status, ms }, i * 100, running);
      reading = r.reading;
      if (r.event === "running" && !running) starts++;
      if (r.event === "stopped") solves.push(ms);
      running = r.event === "running";
    });
    return { solves, starts, running };
  }
  const start: [StackmatStatus, number][] = [["I", 0], ["C", 0], ["A", 0], [" ", 50], [" ", 150], [" ", 250]];

  for (const status of ["S", "I", "C", "L", " ", "?"] as StackmatStatus[]) {
    test(`records one solve when the stopped mat sends "${status}"`, () => {
      const stopped = Array(10).fill([status, 312]) as [StackmatStatus, number][];
      expect(play([...start, ...stopped, ["I", 0]])).toEqual({ solves: [312], starts: 1, running: false });
    });
  }

  test("a reset to zero records nothing", () => {
    expect(play([...start, ["I", 0], ["I", 0]])).toEqual({ solves: [], starts: 1, running: false });
  });

  test("one repeated packet doesn't stop the clock", () => {
    expect(play([...start, [" ", 250], [" ", 450]])).toEqual({ solves: [], starts: 1, running: true });
  });

  test("connecting to a mat that shows an old time records nothing", () => {
    expect(play(Array(8).fill([" ", 9000]))).toEqual({ solves: [], starts: 0, running: false });
  });
});

describe("a stopped mat left alone", () => {
  /** Feed packets through the decoder and readMat, 100 ms apart; returns the solves recorded. */
  function solvesFrom(packets: number[][]) {
    let reading: MatReading | null = null;
    let running = false;
    const solves: number[] = [];
    decode(signal(packets)).forEach((p, i) => {
      const r = readMat(reading, p, i * 100, running);
      reading = r.reading;
      if (r.event === "stopped") solves.push(p.ms);
      running = r.event === "running";
    });
    return solves;
  }
  const solve = [encodePacket("I", 0), encodePacket("A", 0), encodePacket(" ", 100), encodePacket(" ", 200), encodePacket("S", 12345)];
  const still = encodePacket("S", 12345);

  test("a packet that lost its status byte isn't a new solve", () => {
    expect(solvesFrom([...solve, still, still.slice(1), still, still.slice(1), still])).toEqual([12345]);
  });

  test("the same time in hundredths and thousandths isn't a new solve", () => {
    const short = encodePacket("I", 12345, 5);
    const long = encodePacket("I", 12345);
    expect(solvesFrom([...solve, short, long, short, long, long])).toEqual([12345]);
  });

  test("the next solve still counts, even with the same time", () => {
    expect(solvesFrom([...solve, still, ...solve, still])).toEqual([12345, 12345]);
  });

  test("the next solve counts when the reset was missed", () => {
    expect(solvesFrom([...solve, still, encodePacket(" ", 300), encodePacket(" ", 400), encodePacket("S", 15000)])).toEqual([12345, 15000]);
  });
});
