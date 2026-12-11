import { describe, expect, it } from "vitest";
import { addTiming } from "@/lib/voice-timing";

describe("voice timing records", () => {
  it("keeps only the kind and finite numbers: no words, ids or audio can be recorded", () => {
    const rows = addTiming([], { kind: "turn", audibleMs: 2100.6, sttMs: Number.NaN, transcript: "secret", reply: "x" } as never);
    expect(rows).toEqual([{ kind: "turn", audibleMs: 2101 }]);
  });
  it("keeps the newest 300", () => {
    let rows: ReturnType<typeof addTiming> = [];
    for (let i = 0; i < 305; i++) rows = addTiming(rows, { kind: "barge", cancelMs: i });
    expect(rows).toHaveLength(300);
    expect(rows[0].cancelMs).toBe(5);
  });
});
