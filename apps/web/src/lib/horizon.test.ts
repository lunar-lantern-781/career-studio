import { describe, expect, it } from "vitest";
import { SCENES, bezier, ease, hill, mixScene, sceneFor } from "./horizon";

describe("horizon scenes", () => {
  it("chooses the scene from the address and from whether the link was sent", () => {
    expect(sceneFor("/signin", false)).toBe("signin");
    expect(sceneFor("/signup", false)).toBe("signup");
    expect(sceneFor("/signup", true)).toBe("signup-sent");
    expect(sceneFor("/forgot-password", false)).toBe("forgot");
    expect(sceneFor("/forgot-password", true)).toBe("forgot-sent");
    expect(sceneFor("/reset-password", true)).toBe("forgot-sent");
    expect(sceneFor("/complete-signup", false)).toBe("signup");
    expect(sceneFor("/verify-email", false)).toBe("signin");
  });

  it("the sun is lowest on Forgot password and highest once a sign-up link is sent", () => {
    const y = (n: keyof typeof SCENES) => SCENES[n].sun.y;
    expect(y("forgot")).toBeGreaterThan(y("signin"));
    expect(y("signin")).toBeGreaterThan(y("signup"));
    expect(y("signup")).toBeGreaterThan(y("signup-sent"));
    expect(y("forgot")).toBeGreaterThan(y("forgot-sent"));
  });

  it("a morph starts at one scene and ends at the other", () => {
    expect(mixScene(SCENES.signin, SCENES.forgot, 0)).toEqual(SCENES.signin);
    expect(mixScene(SCENES.signin, SCENES.forgot, 1)).toEqual(SCENES.forgot);
    const mid = mixScene(SCENES.signin, SCENES.forgot, 0.5);
    expect(mid.sun.y).toBeCloseTo((SCENES.signin.sun.y + SCENES.forgot.sun.y) / 2);
  });

  it("the easing runs from 0 to 1 and never goes backwards", () => {
    expect(ease(0)).toBeCloseTo(0, 5);
    expect(ease(1)).toBeCloseTo(1, 5);
    const linear = bezier(0, 0, 1, 1);
    expect(linear(0.4)).toBeCloseTo(0.4, 3);
    let last = -1;
    for (let i = 0; i <= 20; i++) {
      const v = ease(i / 20);
      expect(v).toBeGreaterThanOrEqual(last);
      last = v;
    }
  });
});

describe("hill", () => {
  const layer = SCENES.signin.layers[0]!;
  it("draws the same path for the same inputs and moves with the phase", () => {
    expect(hill(390, 220, layer, 0.2, 1)).toBe(hill(390, 220, layer, 0.2, 1));
    expect(hill(390, 220, layer, 0.2, 1)).not.toBe(hill(390, 220, layer, 0.4, 1));
  });
  it("starts left of the frame and ends right of it, in nine points", () => {
    const d = hill(400, 220, layer, 0, 1);
    expect(d.startsWith("M-32.0,")).toBe(true);
    expect(d.match(/C/g)).toHaveLength(8);
    expect(d.endsWith(`${(400 * 1.08).toFixed(1)},${d.split(" ").at(-1)!.split(",")[1]}`)).toBe(true);
  });
});
