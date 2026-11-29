import { describe, expect, it } from "vitest";
import { defaultVisuals, isVisual, visualsForTurn } from "@/lib/visuals";

const v = (transcript: string, scene: Parameters<typeof visualsForTurn>[0]["scene"] = "welcome", emergency = false) => visualsForTurn({ transcript, scene, emergency });

describe("visualsForTurn", () => {
  it("follows what the elder actually said", () => {
    expect(v("my daughter called")).toEqual(["woman"]);
    expect(v("my granddaughter is coming")).toEqual(["girl"]);
    expect(v("నా కూతురు వచ్చింది")).toEqual(["woman"]);
    expect(v("मेरे बच्चे दूर हैं")).toEqual(["family"]);
    expect(v("I like gardening and old songs")).toEqual(["plant", "music"]);
    expect(v("took my BP tablet")).toEqual(["medicine"]);
    expect(v("what are my plans tomorrow")).toEqual(["calendar"]);
  });
  it("never shows more than two and never invents a relation", () => {
    expect(v("my son, daughter and granddaughter love songs and garden").length).toBe(2);
    expect(v("hello")).toEqual([]);
    expect(v("hello", "family")).toEqual(["family"]);
  });
  it("shows only the phone in an emergency", () => {
    expect(v("my daughter garden", "welcome", true)).toEqual(["phone"]);
    expect(v("x", "help")).toEqual(["phone"]);
  });
  it("validates ids", () => {
    expect(isVisual("plant")).toBe(true);
    expect(isVisual("nope")).toBe(false);
    expect(defaultVisuals("welcome")).toEqual([]);
  });
});
