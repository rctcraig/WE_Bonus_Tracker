import { describe, expect, it } from "vitest";
import { isValidIsoDate, parseMoneyInput } from "@/lib/validation";

describe("isValidIsoDate", () => {
  it("accepts real calendar dates", () => {
    expect(isValidIsoDate("2026-05-04")).toBe(true);
    expect(isValidIsoDate("2026-02-28")).toBe(true);
  });

  it("rejects malformed shapes", () => {
    expect(isValidIsoDate("2026-5-4")).toBe(false);
    expect(isValidIsoDate("05/04/2026")).toBe(false);
    expect(isValidIsoDate("")).toBe(false);
  });

  it("rejects shaped-but-impossible dates", () => {
    expect(isValidIsoDate("2026-13-40")).toBe(false);
    expect(isValidIsoDate("2026-02-30")).toBe(false);
    expect(isValidIsoDate("2026-00-10")).toBe(false);
  });
});

describe("parseMoneyInput", () => {
  it("reads figures as typed or pasted from a report", () => {
    expect(parseMoneyInput("164631")).toBe(164631);
    expect(parseMoneyInput("$164,631")).toBe(164631);
    expect(parseMoneyInput(" 1,548.50 ")).toBe(1548.5);
    expect(parseMoneyInput("0")).toBe(0);
  });

  it("treats a blank box as no figure", () => {
    expect(parseMoneyInput("")).toBeNull();
    expect(parseMoneyInput("  ")).toBeNull();
    expect(parseMoneyInput("$")).toBeNull();
  });

  it("refuses anything that is not a plain non-negative amount", () => {
    expect(parseMoneyInput("-500")).toBe("invalid");
    expect(parseMoneyInput("12k")).toBe("invalid");
    expect(parseMoneyInput("1.234")).toBe("invalid");
    expect(parseMoneyInput("(500)")).toBe("invalid");
    expect(parseMoneyInput("n/a")).toBe("invalid");
  });
});
