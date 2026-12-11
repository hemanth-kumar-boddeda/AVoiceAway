import { expect, it } from "vitest";
import { stripDirections } from "@/server/voice/speech";

it("repairs a word that mixes Devanagari into Telugu, and leaves every legitimate mix alone", () => {
  expect(stripDirections("अయ్యో, I am so sorry")).toBe("అయ్యో, I am so sorry");
  expect(stripDirections("అయ్యో, doctor appointment కి cab book చేయడం")).toBe("అయ్యో, doctor appointment కి cab book చేయడం");
  expect(stripDirections("नमस्ते, आज doctor के पास जाना है।")).toBe("नमस्ते, आज doctor के पास जाना है।");
  expect(stripDirections("అవును। हाँ जी")).toBe("అవును। हाँ जी");
});
