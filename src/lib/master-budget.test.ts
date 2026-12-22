import { describe, expect, it } from "vitest";
import { pctOf, summarizeMasterBudget } from "@/lib/master-budget";

describe("pctOf", () => {
  it("returns zero instead of dividing by a zero goal", () => {
    expect(pctOf(5000, 0)).toBe(0);
  });
});

describe("summarizeMasterBudget", () => {
  it("returns nothing when no month has a master goal", () => {
    expect(
      summarizeMasterBudget([
        { month: "2026-11", staffGoal: 100, actual: 90, forecast: 90 },
      ]),
    ).toBeUndefined();
  });

  it("measures the same production against both goals", () => {
    const summary = summarizeMasterBudget([
      {
        month: "2027-01",
        staffGoal: 700_000,
        masterGoal: 750_000,
        actual: 735_000,
        forecast: 735_000,
      },
      {
        month: "2027-02",
        staffGoal: 800_000,
        masterGoal: 850_000,
        actual: 400_000,
        forecast: 820_000,
      },
    ]);

    expect(summary).toBeDefined();
    expect(summary?.staffGoal).toBe(1_500_000);
    expect(summary?.masterGoal).toBe(1_600_000);
    expect(summary?.actual).toBe(1_135_000);
    expect(summary?.forecast).toBe(1_555_000);
    expect(summary?.budgetGap).toBe(100_000);
    expect(summary?.forecastVarianceToStaff).toBe(55_000);
    expect(summary?.forecastVarianceToMaster).toBe(-45_000);
    expect(summary?.forecastPctOfStaff).toBeCloseTo(103.67, 2);
    expect(summary?.forecastPctOfMaster).toBeCloseTo(97.19, 2);
    expect(summary?.missingMonths).toBe(0);
  });

  it("leaves months without a master goal out of both sides", () => {
    const summary = summarizeMasterBudget([
      { month: "2026-12", staffGoal: 1_000_000, actual: 900_000, forecast: 900_000 },
      {
        month: "2027-01",
        staffGoal: 700_000,
        masterGoal: 750_000,
        actual: 720_000,
        forecast: 720_000,
      },
    ]);

    // December has no master goal, so its staff goal and production must not
    // leak into the comparison.
    expect(summary?.missingMonths).toBe(1);
    expect(summary?.staffGoal).toBe(700_000);
    expect(summary?.actual).toBe(720_000);
    expect(summary?.pctOfMaster).toBeCloseTo(96, 5);
  });

  it("treats a master goal of zero as entered", () => {
    const summary = summarizeMasterBudget([
      { month: "2027-01", staffGoal: 100, masterGoal: 0, actual: 50, forecast: 50 },
    ]);

    expect(summary?.months).toHaveLength(1);
    expect(summary?.pctOfMaster).toBe(0);
  });
});
