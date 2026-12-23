import { describe, expect, it } from "vitest";
import { teamAverages } from "@/lib/doctor-production";

describe("teamAverages", () => {
  const figures = [
    { doctorId: "a", month: "2026-10", amount: 150_000 },
    { doctorId: "b", month: "2026-10", amount: 180_000 },
    { doctorId: "c", month: "2026-10", amount: 120_000 },
    { doctorId: "a", month: "2026-11", amount: 150_000 },
    { doctorId: "b", month: "2026-11", amount: 170_000 },
    { doctorId: "a", month: "2026-09", amount: 140_000 },
  ];

  it("averages a month across the doctors with a figure", () => {
    expect(teamAverages(figures)).toEqual([
      { month: "2026-10", amount: 150_000 },
    ]);
  });

  it("holds back a month with fewer than three doctors", () => {
    // With two doctors, either could work out the other's figure from the
    // average; with one, the average is that doctor's figure.
    const months = teamAverages(figures).map((row) => row.month);

    expect(months).not.toContain("2026-11");
    expect(months).not.toContain("2026-09");
  });

  it("counts doctors, not rows", () => {
    const repeated = [
      { doctorId: "a", month: "2026-10", amount: 100 },
      { doctorId: "a", month: "2026-10", amount: 100 },
      { doctorId: "b", month: "2026-10", amount: 100 },
    ];

    expect(teamAverages(repeated)).toEqual([]);
  });
});
