import { describe, expect, it } from "vitest";
import {
  adjustedProduction,
  monthBonusLevel,
  nextTierForPercent,
  summarizeDriveForNine,
  summarizeMonth,
  tierForPercent,
} from "@/lib/bonus-calculations";
import type {
  BonusTier,
  DriveForNineCampaign,
  MonthPlan,
  MonthlyGoal,
} from "@/lib/types";

const tiers: BonusTier[] = [
  { thresholdPct: 97, amount: 50 },
  { thresholdPct: 100, amount: 125 },
  { thresholdPct: 103, amount: 150 },
  { thresholdPct: 106, amount: 200 },
  { thresholdPct: 109, amount: 500 },
];

function goal(overrides: Partial<MonthlyGoal> = {}): MonthlyGoal {
  return {
    month: "2026-05",
    label: "May",
    staffGoal: 100000,
    closed: false,
    ...overrides,
  };
}

describe("adjustedProduction", () => {
  it("subtracts credit adjustments from total production", () => {
    expect(
      adjustedProduction({
        date: "2026-05-04",
        totalProduction: 1000,
        creditAdjustments: 250,
      }),
    ).toBe(750);
  });
});

describe("tierForPercent", () => {
  it("is inclusive at the exact threshold", () => {
    expect(tierForPercent(tiers, 97)?.amount).toBe(50);
    expect(tierForPercent(tiers, 100)?.amount).toBe(125);
  });

  it("returns the highest tier the percent clears", () => {
    expect(tierForPercent(tiers, 110)?.amount).toBe(500);
    expect(tierForPercent(tiers, 104.5)?.amount).toBe(150);
  });

  it("returns undefined below the lowest threshold", () => {
    expect(tierForPercent(tiers, 96.99)).toBeUndefined();
  });
});

describe("nextTierForPercent", () => {
  it("returns the next threshold strictly above the current percent", () => {
    expect(nextTierForPercent(tiers, 100)?.thresholdPct).toBe(103);
    expect(nextTierForPercent(tiers, 96)?.thresholdPct).toBe(97);
  });

  it("returns undefined once the top tier is reached", () => {
    expect(nextTierForPercent(tiers, 109)).toBeUndefined();
  });
});

describe("summarizeMonth", () => {
  it("totals adjusted production for an open month with no plan", () => {
    const result = summarizeMonth(goal(), undefined, [
      { date: "2026-05-04", totalProduction: 60000, creditAdjustments: 0 },
      { date: "2026-05-05", totalProduction: 50000, creditAdjustments: 10000 },
    ]);

    expect(result.actual).toBe(100000);
    expect(result.pctOfGoal).toBe(100);
    expect(result.forecast).toBe(100000);
  });

  it("freezes the forecast at actual for a closed month", () => {
    const plan: MonthPlan = {
      month: "2026-05",
      tracksDoctors: false,
      plannedWorkdayCount: 2,
      plannedProductionDates: ["2026-05-04", "2026-05-05"],
      avgMthDoctorDay: 20000,
      avgFridayDoctorDay: 10000,
      scheduledDays: [
        { date: "2026-05-04", dayType: "mth", doctors: 1 },
        { date: "2026-05-05", dayType: "mth", doctors: 1 },
      ],
    };

    const result = summarizeMonth(goal({ closed: true }), plan, [
      { date: "2026-05-04", totalProduction: 30000, creditAdjustments: 0 },
    ]);

    // Closed: no remaining-schedule expectation should inflate the forecast.
    expect(result.forecast).toBe(result.actual);
  });

  it("uses the official S1P actual for a closed month", () => {
    // February: official 936,157.98 / 862,853.09 = 108.50% (not the internal
    // 947,129 historical total, which would land a full tier higher).
    const result = summarizeMonth(
      goal({
        staffGoal: 862853.09,
        closed: true,
        officialS1PActual: 936157.98,
        historicalAdjustedActual: 947129,
      }),
    );

    expect(result.actual).toBe(936157.98);
    expect(result.pctOfGoal).toBeCloseTo(108.5, 1);
    expect(tierForPercent(tiers, result.pctOfGoal)?.amount).toBe(200);
  });

  it("keeps the internal historical total for an open month", () => {
    const result = summarizeMonth(
      goal({
        closed: false,
        officialS1PActual: 999999,
        historicalAdjustedActual: 90000,
      }),
    );

    // Open months must not adopt the closed-scoreboard official actual.
    expect(result.actual).toBe(90000);
  });

  it("does not double-count an open month that has a historical total and a plan", () => {
    const plan: MonthPlan = {
      month: "2026-05",
      tracksDoctors: false,
      plannedWorkdayCount: 2,
      plannedProductionDates: ["2026-05-04", "2026-05-05"],
      avgMthDoctorDay: 20000,
      avgFridayDoctorDay: 10000,
      scheduledDays: [
        { date: "2026-05-04", dayType: "mth", doctors: 6 },
        { date: "2026-05-05", dayType: "mth", doctors: 6 },
      ],
    };

    // Open month, monthly import, no daily rows entered: every scheduled day
    // would otherwise be treated as "remaining" and inflate the forecast.
    const result = summarizeMonth(
      goal({ closed: false, historicalAdjustedActual: 250000 }),
      plan,
      [],
    );

    expect(result.actual).toBe(250000);
    expect(result.remainingExpected).toBe(0);
    expect(result.remainingSchedule).toHaveLength(0);
    expect(result.forecast).toBe(250000);
  });

  it("guards against a zero goal", () => {
    const result = summarizeMonth(goal({ staffGoal: 0 }), undefined, []);
    expect(result.pctOfGoal).toBe(0);
  });
});

describe("summarizeDriveForNine", () => {
  const campaign: DriveForNineCampaign = {
    month: "2026-04",
    active: true,
    qualificationPct: 115,
    result: "qualified_pending",
  };

  it("marks qualified once actual clears the threshold", () => {
    const summary = summarizeMonth(goal({ staffGoal: 100000 }), undefined, [
      { date: "2026-04-10", totalProduction: 120000, creditAdjustments: 0 },
    ]);
    const result = summarizeDriveForNine(campaign, summary);

    expect(result.threshold).toBeCloseTo(115000, 4);
    expect(result.qualified).toBe(true);
    expect(result.toQualify).toBe(0);
  });

  it("reports the gap remaining when below the threshold", () => {
    const summary = summarizeMonth(goal({ staffGoal: 100000 }), undefined, [
      { date: "2026-04-10", totalProduction: 100000, creditAdjustments: 0 },
    ]);
    const result = summarizeDriveForNine(campaign, summary);

    expect(result.qualified).toBe(false);
    expect(result.toQualify).toBeCloseTo(15000, 4);
  });

  it("is inactive for a campaign that is not running", () => {
    const summary = summarizeMonth(goal(), undefined, []);
    const result = summarizeDriveForNine(
      { ...campaign, active: false },
      summary,
    );

    expect(result.shortLabel).toBe("Not active");
  });
});

describe("monthBonusLevel", () => {
  const month = (actual: number, overrides: Partial<MonthlyGoal> = {}) => {
    const monthGoal = goal({ month: "2026-05", closed: true, ...overrides });

    return {
      actual,
      pctOfGoal: (actual / monthGoal.staffGoal) * 100,
      goal: monthGoal,
    };
  };

  it("names the tier a finished month reached", () => {
    expect(monthBonusLevel(month(104_500), tiers, "2026-12")).toEqual({
      state: "reached",
      tier: { thresholdPct: 103, amount: 150 },
      final: true,
    });
    expect(monthBonusLevel(month(97_000), tiers, "2026-12")).toMatchObject({
      state: "reached",
      tier: { thresholdPct: 97, amount: 50 },
    });
    expect(monthBonusLevel(month(130_000), tiers, "2026-12")).toMatchObject({
      tier: { thresholdPct: 109, amount: 500 },
    });
  });

  it("says how far short a month was of the lowest tier", () => {
    expect(monthBonusLevel(month(92_500), tiers, "2026-12")).toEqual({
      state: "missed",
      lowestTier: { thresholdPct: 97, amount: 50 },
      shortBy: 4_500,
      final: true,
    });
  });

  it("marks a month that has ended but is not closed as not final", () => {
    const open = month(101_000, { closed: false });

    expect(monthBonusLevel(open, tiers, "2026-06")).toMatchObject({
      state: "reached",
      tier: { thresholdPct: 100, amount: 125 },
      final: false,
    });
  });

  it("does not judge the month in progress or a month with nothing recorded", () => {
    expect(
      monthBonusLevel(month(60_000, { closed: false }), tiers, "2026-05"),
    ).toEqual({ state: "in-progress" });
    expect(
      monthBonusLevel(month(0, { closed: false }), tiers, "2026-05"),
    ).toEqual({ state: "none" });
    expect(
      monthBonusLevel(month(0, { month: "2027-03", closed: false }), tiers, "2026-12"),
    ).toEqual({ state: "none" });
    expect(monthBonusLevel(month(0), tiers, "2026-12")).toEqual({
      state: "none",
    });
  });

  it("has no level to name when no tiers are set up", () => {
    expect(monthBonusLevel(month(120_000), [], "2026-12")).toEqual({
      state: "missed",
      lowestTier: undefined,
      shortBy: undefined,
      final: true,
    });
  });
});
