import { describe, expect, it } from "vitest";
import { CALIBRATION, levelGain, SOUND_IDS } from "./ambient-synth";
import { activeScene, SCENES, sceneLevels } from "./ambient";

describe("relax sounds", () => {
  it("maps slider level to gain on a squared curve, clamped to 0–1", () => {
    expect(levelGain("rain", 0)).toBe(0);
    expect(levelGain("rain", 1)).toBeCloseTo(CALIBRATION.rain);
    expect(levelGain("rain", 0.5)).toBeCloseTo(CALIBRATION.rain / 4);
    expect(levelGain("rain", 2)).toBeCloseTo(CALIBRATION.rain);
    expect(levelGain("rain", -1)).toBe(0);
  });

  it("fills every sound in a scene, and recognises a scene from its levels", () => {
    for (const s of SCENES) {
      const lv = sceneLevels(s);
      expect(Object.keys(lv).sort()).toEqual([...SOUND_IDS].sort());
      expect(activeScene(lv)?.id).toBe(s.id);
    }
    const custom = { ...sceneLevels(SCENES[0]), rain: 0.3 };
    expect(activeScene(custom)).toBeNull();
  });

  it("has scenes with unique ids, each playing something", () => {
    expect(new Set(SCENES.map((s) => s.id)).size).toBe(SCENES.length);
    for (const s of SCENES) expect(Object.values(s.levels).some((v) => (v ?? 0) > 0)).toBe(true);
  });
});
