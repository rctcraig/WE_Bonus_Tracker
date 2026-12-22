import { describe, expect, it } from "vitest";
import { doctorYearEnd, yearEndMonths, yearEndTotals } from "@/lib/year-end";
import type {
  DayType,
  Doctor,
  DoctorDay,
  MonthPlan,
  MonthlyGoal,
} from "@/lib/types";

const goals: MonthlyGoal[] = [
  // Imported as a single total: production but no daily detail.
  {
    month: "2027-01",
    label: "January",
    staffGoal: 700_000,
    closed: true,
    officialS1PActual: 710_000,
  },
  // Planned by doctor, closed with an official number.
  {
    month: "2027-02",
    label: "February",
    staffGoal: 100_000,
    closed: true,
    officialS1PActual: 101_000,
  },
  // Planned by headcount, still open.
  { month: "2027-03", label: "March", staffGoal: 100_000, closed: false },
  { month: "2028-01", label: "January", staffGoal: 1, closed: false },
];

const plans: MonthPlan[] = [
  {
    month: "2027-02",
    tracksDoctors: true,
    plannedWorkdayCount: 4,
    plannedProductionDates: [],
    avgMthDoctorDay: 0,
    avgFridayDoctorDay: 0,
    scheduledDays: [
      { date: "2027-02-01", dayType: "mth", doctors: 5, attendanceConfirmed: true },
      { date: "2027-02-02", dayType: "mth", doctors: 4.5, attendanceConfirmed: true },
      { date: "2027-02-05", dayType: "friday", doctors: 3, attendanceConfirmed: false },
      // Scheduled, never entered.
      { date: "2027-02-08", dayType: "mth", doctors: 5 },
    ],
  },
  {
    month: "2027-03",
    tracksDoctors: false,
    plannedWorkdayCount: 1,
    plannedProductionDates: [],
    avgMthDoctorDay: 0,
    avgFridayDoctorDay: 0,
    scheduledDays: [{ date: "2027-03-01", dayType: "mth", doctors: 5 }],
  },
];

const entries = [
  { date: "2027-02-01", totalProduction: 51_000, creditAdjustments: 1_000 },
  { date: "2027-02-02", totalProduction: 45_000, creditAdjustments: 0 },
  { date: "2027-02-05", totalProduction: 15_000, creditAdjustments: 0 },
  // A Saturday with no schedule row.
  { date: "2027-02-06", totalProduction: 2_000, creditAdjustments: 0 },
  { date: "2027-03-01", totalProduction: 48_000, creditAdjustments: 0 },
  { date: "2028-01-03", totalProduction: 99_000, creditAdjustments: 0 },
];

describe("yearEndMonths", () => {
  const months = yearEndMonths(goals, plans, entries, "2027");

  it("covers only the requested year", () => {
    expect(months.map((month) => month.month)).toEqual([
      "2027-01",
      "2027-02",
      "2027-03",
    ]);
  });

  it("splits entries by the kind of day and counts the doctor-days behind them", () => {
    const february = months[1];

    expect(february.entryProduction).toEqual({
      mth: 95_000,
      friday: 15_000,
      unscheduled: 2_000,
    });
    expect(february.doctorDays).toEqual({ mth: 9.5, friday: 3 });
    expect(february.workdays).toEqual({ mth: 2, friday: 1 });
    expect(february.entryDays).toBe(4);
    // The scoreboard figure is the official number once closed.
    expect(february.production).toBe(101_000);
    // The Friday and the unscheduled Saturday both lack confirmed doctors.
    expect(february.unconfirmedDays).toBe(2);
  });

  it("does not count confirmation for a headcount month", () => {
    const march = months[2];

    expect(march.tracksDoctors).toBe(false);
    expect(march.unconfirmedDays).toBe(0);
    expect(march.production).toBe(48_000);
  });

  it("reports an imported month as production with no daily detail", () => {
    expect(months[0]).toMatchObject({
      production: 710_000,
      entryDays: 0,
      doctorDays: { mth: 0, friday: 0 },
    });
  });
});

describe("yearEndTotals", () => {
  const totals = yearEndTotals(yearEndMonths(goals, plans, entries, "2027"));

  it("gives exact per-doctor-day rates by kind of day", () => {
    // Mon-Thu: (50,000 + 45,000 + 48,000) over (5 + 4.5 + 5) doctor-days.
    expect(totals.rates.mth).toBeCloseTo(143_000 / 14.5, 8);
    expect(totals.rates.friday).toBe(5_000);
    expect(totals.doctorDays).toEqual({ mth: 14.5, friday: 3 });
    expect(totals.averageDoctors.mth).toBeCloseTo(14.5 / 3, 10);
    expect(totals.averageDoctors.friday).toBe(3);
  });

  it("reports how complete the year is", () => {
    expect(totals.months).toBe(3);
    expect(totals.closedMonths).toBe(2);
    expect(totals.monthsWithoutDailyDetail).toBe(1);
    expect(totals.headcountMonths).toBe(1);
    expect(totals.unconfirmedDays).toBe(2);
    expect(totals.production).toBe(710_000 + 101_000 + 48_000);
    expect(totals.entryProduction.unscheduled).toBe(2_000);
  });

  it("has no rates for a year with no entries", () => {
    const empty = yearEndTotals(yearEndMonths(goals, plans, entries, "2025"));

    expect(empty.months).toBe(0);
    expect(empty.rates).toEqual({ mth: undefined, friday: undefined });
  });
});

describe("doctorYearEnd", () => {
  function doctor(id: string, contracted?: number): Doctor {
    return {
      id,
      fullName: `Doctor ${id}`,
      shortName: id,
      sortOrder: id === "a" ? 1 : 2,
      usualDays: [1, 1, 1, 1, 0],
      contractedDays: contracted === undefined ? {} : { "2027": contracted },
    };
  }

  const days: DoctorDay[] = [
    { doctorId: "a", date: "2027-02-01", scheduled: 1, worked: 1 },
    // Scheduled, confirmed out.
    { doctorId: "a", date: "2027-02-02", scheduled: 1, worked: 0 },
    // A Friday worked as a half day.
    { doctorId: "a", date: "2027-02-05", scheduled: 1, worked: 0.5 },
    // Not scheduled, came in.
    { doctorId: "a", date: "2027-02-06", scheduled: 0, worked: 1 },
    // Scheduled later, not confirmed yet.
    { doctorId: "a", date: "2027-02-08", scheduled: 1 },
    { doctorId: "b", date: "2027-02-01", scheduled: 1, worked: 1 },
    { doctorId: "a", date: "2026-12-01", scheduled: 1, worked: 1 },
  ];
  const dayTypes = new Map<string, DayType>([
    ["2027-02-01", "mth"],
    ["2027-02-02", "mth"],
    ["2027-02-05", "friday"],
  ]);

  it("counts confirmed days by kind of day against the contract", () => {
    const [a, b] = doctorYearEnd(
      [doctor("b"), doctor("a", 2)],
      days,
      dayTypes,
      "2027",
    );

    expect(a.doctor.id).toBe("a");
    // 02-06 is a Saturday with no schedule row: counted as a Mon-Thu-type day.
    expect(a.worked).toEqual({ mth: 2, friday: 0.5, total: 2.5 });
    expect(a.contracted).toBe(2);
    expect(a.beyondContract).toBe(0.5);
    expect(a.scheduled).toBe(3);
    expect(a.outWhenScheduled).toBe(1.5);
    expect(a.addedDays).toBe(1);
    expect(a.halfDays).toBe(1);
    expect(a.unconfirmedScheduled).toBe(1);
    // No contract entered: days, but nothing to compare them with.
    expect(b.worked.total).toBe(1);
    expect(b.contracted).toBeUndefined();
    expect(b.beyondContract).toBeUndefined();
  });

  it("includes a contracted doctor with no days, and skips one with nothing", () => {
    const rows = doctorYearEnd(
      [doctor("a", 200), doctor("b")],
      [],
      dayTypes,
      "2027",
    );

    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      worked: { total: 0 },
      beyondContract: -200,
    });
  });
});
