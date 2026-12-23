import { describe, expect, it } from "vitest";
import { CHECK, FRAME_WIDTH, WAVE_WIDTH } from "@/components/logo-art";
import { logoTube } from "@/components/motion/logo-tube";

const distance = (a: readonly number[], b: readonly number[]) => Math.hypot(b[0] - a[0], b[1] - a[1]);

describe("logoTube", () => {
  const { samples, stemCut } = logoTube();
  const first = samples[0];
  const last = samples[samples.length - 1];

  it("runs as one unbroken line from the stem's cut end to the tip of the check", () => {
    expect(first.point).toEqual([FRAME_WIDTH / 2, stemCut[0][1]]);
    expect(first.tangent).toEqual([0, -1]);
    expect(last.point[0]).toBeCloseTo(CHECK[2][0]);
    expect(last.point[1]).toBeCloseTo(CHECK[2][1]);
    const gaps = samples.slice(1).map((sample, i) => distance(samples[i].point, sample.point));
    expect(Math.max(...gaps)).toBeLessThanOrEqual(1.5);
  });

  it("slants the stem's end the way the wave passes below it", () => {
    expect(stemCut[0][0]).toBe(FRAME_WIDTH);
    expect(stemCut[1][0]).toBe(0);
    expect(stemCut[0][1]).toBeLessThan(stemCut[1][1]);
  });

  it("is as thick as the D, and narrows to the wave's width up the leg", () => {
    const radii = samples.map((sample) => sample.radius);
    expect(first.radius).toBe(FRAME_WIDTH / 2);
    expect(last.radius).toBe(WAVE_WIDTH / 2);
    expect(Math.max(...radii)).toBe(FRAME_WIDTH / 2);
    expect(Math.min(...radii)).toBe(WAVE_WIDTH / 2);
  });

  it("turns the check's corner in place, like a round line join", () => {
    const atCorner = samples.filter((sample) => distance(sample.point, CHECK[1]) < 1e-9);
    expect(atCorner.length).toBeGreaterThan(2);
    expect(new Set(atCorner.map((sample) => sample.tangent.join())).size).toBe(atCorner.length);
  });

  it("takes the flat mark's colors, with no jump where one gradient hands over to the next", () => {
    expect(last.color.map((channel) => Math.round(channel * 255))).toEqual([0x14, 0xb2, 0xd1]);
    const jumps = samples
      .slice(1)
      .map((sample, i) => Math.max(...sample.color.map((channel, k) => Math.abs(channel - samples[i].color[k]))));
    expect(Math.max(...jumps)).toBeLessThan(0.06);
  });
});
