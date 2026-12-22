import { describe, expect, it } from "vitest";
import {
  actualRatesForYear,
  bridgeMonth,
  doctorDaysForMonth,
  equivalentDoctorDays,
  hasBudgetRates,
  summarizeBridge,
} from "@/lib/budget-bridge";
import type { MonthPlan } from "@/lib/types";

// The 2027 budget's rates: 2026 averages plus 6.5%.
const rates = { mth: 9889, friday: 5649 };

describe("equivalentDoctorDays", () => {
  it("counts a Friday as the ratio of the two rates", () => {
    expect(equivalentDoctorDays({ mth: 10, friday: 0 }, rates)).toBe(10);
    expect(equivalentDoctorDays({ mth: 0, friday: 7 }, rates)).toBeCloseTo(
      (7 * 5649) / 9889,
      10,
    );
  });

  it("reproduces the contracted-days budget", () => {
    // 862 Mon-Thu + 156 Friday contracted doctor-days at the target rates is
    // the $9.41M staff budget.
    const days = equivalentDoctorDays({ mth: 862, friday: 156 }, rates);

    expect(days * rates.mth).toBeCloseTo(862 * 9889 + 156 * 5649, 6);
    expect(Math.round((days * rates.mth) / 1000)).toBe(9406);
  });
});

describe("hasBudgetRates", () => {
  it("needs a positive Mon-Thu rate", () => {
    expect(hasBudgetRates(undefined)).toBe(false);
    expect(hasBudgetRates({ mth: 0, friday: 0 })).toBe(false);
    expect(hasBudgetRates(rates)).toBe(true);
  });
});

describe("doctorDaysForMonth", () => {
  const plan: MonthPlan = {
    month: "2027-01",
    tracksDoctors: true,
    plannedWorkdayCount: 4,
    plannedProductionDates: [],
    avgMthDoctorDay: 9889,
    avgFridayDoctorDay: 5649,
    scheduledDays: [
      { date: "2027-01-04", dayType: "mth", doctors: 5 },
      { date: "2027-01-05", dayType: "mth", doctors: 4.5 },
      { date: "2027-01-08", dayType: "friday", doctors: 3 },
      { date: "2027-01-11", dayType: "mth", doctors: 5 },
    ],
  };

  it("counts only days with production when measuring what was worked", () => {
    expect(
      doctorDaysForMonth(plan, ["2027-01-04", "2027-01-05", "2027-01-08"], "worked"),
    ).toEqual({ mth: 9.5, friday: 3 });
  });

  it("adds the days still scheduled when forecasting", () => {
    expect(doctorDaysForMonth(plan, ["2027-01-04"], "forecast")).toEqual({
      mth: 14.5,
      friday: 3,
    });
  });

  it("is empty for a month with no schedule", () => {
    expect(doctorDaysForMonth(undefined, ["2027-01-04"], "worked")).toEqual({
      mth: 0,
      friday: 0,
    });
  });
});

describe("bridgeMonth", () => {
  it("splits variance exactly into productivity and days, for both budgets", () => {
    const month = bridgeMonth(
      {
        month: "2027-01",
        production: 760_000,
        doctorDays: { mth: 68, friday: 12 },
        staffGoal: 719_000,
        masterGoal: 756_000,
      },
      rates,
    );

    expect(month).toBeDefined();
    if (!month?.master) throw new Error("expected a master side");

    // The identity the whole section rests on.
    expect(month.rateEffect + month.staff.daysEffect).toBeCloseTo(
      month.staff.variance,
      6,
    );
    expect(month.rateEffect + month.master.daysEffect).toBeCloseTo(
      month.master.variance,
      6,
    );
    expect(month.staff.variance).toBe(41_000);
    expect(month.master.variance).toBe(4_000);
    // One productivity effect serves both budgets; only the days differ, by
    // exactly the gap between the goals.
    expect(month.staff.daysEffect - month.master.daysEffect).toBeCloseTo(
      37_000,
      6,
    );
    expect(month.equivalentDays).toBeCloseTo(68 + (12 * 5649) / 9889, 10);
    expect(month.rate).toBeCloseTo(760_000 / month.equivalentDays, 10);
  });

  it("shows pure productivity when exactly the budgeted days were worked", () => {
    // 70 equivalent days budgeted and worked, at $10,000 instead of $9,889.
    const month = bridgeMonth(
      {
        month: "2027-02",
        production: 700_000,
        doctorDays: { mth: 70, friday: 0 },
        staffGoal: 70 * 9889,
      },
      rates,
    );

    expect(month?.staff.daysDifference).toBeCloseTo(0, 10);
    expect(month?.staff.daysEffect).toBeCloseTo(0, 6);
    expect(month?.rateEffect).toBeCloseTo(70 * 111, 6);
    expect(month?.master).toBeUndefined();
  });

  it("shows pure days when the rate is on target but extra days were worked", () => {
    const month = bridgeMonth(
      {
        month: "2027-03",
        production: 75 * 9889,
        doctorDays: { mth: 75, friday: 0 },
        staffGoal: 70 * 9889,
      },
      rates,
    );

    expect(month?.rateEffect).toBeCloseTo(0, 6);
    expect(month?.staff.daysDifference).toBeCloseTo(5, 10);
    expect(month?.staff.daysEffect).toBeCloseTo(5 * 9889, 6);
  });

  it("returns nothing for a month with no doctor-days", () => {
    expect(
      bridgeMonth(
        {
          month: "2026-02",
          production: 936_158,
          doctorDays: { mth: 0, friday: 0 },
          staffGoal: 862_853,
        },
        rates,
      ),
    ).toBeUndefined();
  });
});

describe("summarizeBridge", () => {
  const months = [
    bridgeMonth(
      {
        month: "2027-01",
        production: 760_000,
        doctorDays: { mth: 68, friday: 12 },
        staffGoal: 719_000,
        masterGoal: 756_000,
      },
      rates,
    ),
    bridgeMonth(
      {
        month: "2027-02",
        production: 700_000,
        doctorDays: { mth: 66, friday: 12 },
        staffGoal: 746_000,
        masterGoal: 784_000,
      },
      rates,
    ),
  ].flatMap((month) => (month ? [month] : []));

  it("totals equal the sum of the months and still reconcile", () => {
    const total = summarizeBridge(months, rates);

    if (!total?.master) throw new Error("expected totals with a master side");

    expect(total.rateEffect).toBeCloseTo(
      months[0].rateEffect + months[1].rateEffect,
      6,
    );
    expect(total.staff.daysEffect).toBeCloseTo(
      months[0].staff.daysEffect + months[1].staff.daysEffect,
      6,
    );
    expect(total.rateEffect + total.staff.daysEffect).toBeCloseTo(
      total.staff.variance,
      6,
    );
    expect(total.master.rateEffect + total.master.daysEffect).toBeCloseTo(
      total.master.variance,
      6,
    );
    expect(total.staff.variance).toBe(1_460_000 - 1_465_000);
    expect(total.doctorDays).toEqual({ mth: 134, friday: 24 });
  });

  it("limits the master side to months that have a master goal", () => {
    const mixed = [
      ...months,
      bridgeMonth(
        {
          month: "2027-03",
          production: 800_000,
          doctorDays: { mth: 80, friday: 0 },
          staffGoal: 790_000,
        },
        rates,
      ),
    ].flatMap((month) => (month ? [month] : []));
    const total = summarizeBridge(mixed, rates);

    expect(total?.months).toBe(3);
    expect(total?.master?.months).toBe(2);
    expect(total?.master?.goal).toBe(756_000 + 784_000);
    expect(total?.master?.variance).toBe(1_460_000 - 1_540_000);
    expect(
      (total?.master?.rateEffect ?? 0) + (total?.master?.daysEffect ?? 0),
    ).toBeCloseTo(total?.master?.variance ?? 1, 6);
  });

  it("returns nothing for no months", () => {
    expect(summarizeBridge([], rates)).toBeUndefined();
  });
});

describe("actualRatesForYear", () => {
  const plans: MonthPlan[] = [
    {
      month: "2026-11",
      tracksDoctors: false,
      plannedWorkdayCount: 3,
      plannedProductionDates: [],
      avgMthDoctorDay: 0,
      avgFridayDoctorDay: 0,
      scheduledDays: [
        { date: "2026-11-02", dayType: "mth", doctors: 6 },
        { date: "2026-11-03", dayType: "mth", doctors: 4 },
        { date: "2026-11-06", dayType: "friday", doctors: 3 },
        // Scheduled but never entered: must not count.
        { date: "2026-11-09", dayType: "mth", doctors: 6 },
      ],
    },
    {
      month: "2027-01",
      tracksDoctors: true,
      plannedWorkdayCount: 1,
      plannedProductionDates: [],
      avgMthDoctorDay: 0,
      avgFridayDoctorDay: 0,
      scheduledDays: [{ date: "2027-01-04", dayType: "mth", doctors: 5 }],
    },
  ];
  const entries = [
    { date: "2026-11-02", totalProduction: 61_000, creditAdjustments: 1_000 },
    { date: "2026-11-03", totalProduction: 40_000, creditAdjustments: 0 },
    { date: "2026-11-06", totalProduction: 15_000, creditAdjustments: 0 },
    { date: "2027-01-04", totalProduction: 99_000, creditAdjustments: 0 },
  ];

  it("divides adjusted production by doctor-days, per day type, for one year", () => {
    expect(actualRatesForYear(plans, entries, "2026")).toEqual({
      mth: 10_000,
      friday: 5_000,
    });
  });

  it("is empty for a year with no matched days", () => {
    expect(actualRatesForYear(plans, entries, "2025")).toEqual({
      mth: undefined,
      friday: undefined,
    });
  });
});
