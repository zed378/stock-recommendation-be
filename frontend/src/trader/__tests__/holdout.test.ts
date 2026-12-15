import { describe, expect, it } from "vitest";
import { holdoutBody, holdoutLoosens, holdoutProblem, holdoutText, parseHoldoutText } from "@/trader/holdout";

const NOW = new Date("2026-12-15T12:00:00Z");

describe("holdout.ts: the held-out backtest window", () => {
  it("reads a bare date as midnight UTC and a zoned time as itself", () => {
    expect(parseHoldoutText("2026-09-01")?.toISOString()).toBe("2026-09-01T00:00:00.000Z");
    expect(parseHoldoutText("2026-09-01T08:30:00Z")?.toISOString()).toBe("2026-09-01T08:30:00.000Z");
    expect(parseHoldoutText("2026-09-01 08:30")?.toISOString()).toBe("2026-09-01T08:30:00.000Z");
    expect(parseHoldoutText("2026-09-01T08:30:00+07:00")?.toISOString()).toBe("2026-09-01T01:30:00.000Z");
  });

  it("rejects text that is not a date and impossible dates", () => {
    for (const bad of ["", "tomorrow", "01/09/2026", "2026-13-01", "2026-02-30T99:00", "95%", "0"]) {
      expect(parseHoldoutText(bad), bad).toBeNull();
    }
  });

  it("treats empty as valid (no holdout), refuses junk and the future", () => {
    expect(holdoutProblem("", NOW)).toBeNull();
    expect(holdoutProblem("2026-09-01", NOW)).toBeNull();
    expect(holdoutProblem("next week", NOW)).toBe("trader.holdout.invalid");
    expect(holdoutProblem("2027-01-01", NOW)).toBe("trader.holdout.future");
    expect(holdoutProblem("2026-12-15T12:00:00Z", NOW)).toBeNull(); // exactly now is not the future
  });

  it("sends a UTC instant, or null when there is none", () => {
    expect(holdoutBody("2026-09-01")).toBe("2026-09-01T00:00:00.000Z");
    expect(holdoutBody("")).toBeNull();
  });

  it("asks for the password only when data goes back to development", () => {
    const current = "2026-09-01T00:00:00Z";
    expect(holdoutLoosens(null, "2026-09-01")).toBe(false); // setting one where none existed protects data
    expect(holdoutLoosens(current, "2026-08-01")).toBe(false); // earlier: more holdout
    expect(holdoutLoosens(current, "2026-09-01")).toBe(false); // unchanged
    expect(holdoutLoosens(current, "2026-10-01")).toBe(true); // later: releases data
    expect(holdoutLoosens(current, "")).toBe(true); // clearing releases all of it
    expect(holdoutLoosens(current, "garbage")).toBe(false); // invalid input never reaches the server
  });

  it("shows a stored instant without the empty milliseconds", () => {
    expect(holdoutText("2026-09-01T00:00:00.000Z")).toBe("2026-09-01T00:00:00Z");
    expect(holdoutText(null)).toBe("");
  });
});
