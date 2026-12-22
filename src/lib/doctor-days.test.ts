import { describe, expect, it } from "vitest";
import {
  attendanceForDate,
  dayTypeForDate,
  doctorsForDate,
  isDoctorFraction,
  scheduledForDate,
  sumFractions,
  toDoctorFraction,
  unconfirmedEntryDates,
  usualScheduleForDate,
  workedDays,
} from "@/lib/doctor-days";
import type { Doctor, DoctorDay } from "@/lib/types";

function doctor(id: string, overrides: Partial<Doctor> = {}): Doctor {
  return {
    id,
    fullName: `Doctor ${id}`,
    shortName: id,
    sortOrder: 0,
    usualDays: [1, 1, 1, 1, 0],
    contractedDays: {},
    ...overrides,
  };
}

// 2027-01-04 is a Monday; 2027-01-08 is a Friday; 2027-01-09 is a Saturday.
const monday = "2027-01-04";
const friday = "2027-01-08";
const saturday = "2027-01-09";

describe("fractions", () => {
  it("accepts only off, half and full", () => {
    expect([0, 0.5, 1].every(isDoctorFraction)).toBe(true);
    expect([0.25, 2, -1, "1", null].some(isDoctorFraction)).toBe(false);
  });

  it("coerces database strings and rejects anything else to off", () => {
    expect(toDoctorFraction("0.5")).toBe(0.5);
    expect(toDoctorFraction("1.0")).toBe(1);
    expect(toDoctorFraction(0.3)).toBe(0);
    expect(toDoctorFraction(undefined)).toBe(0);
  });
});

describe("dayTypeForDate", () => {
  it("treats Friday as its own day type", () => {
    expect(dayTypeForDate(monday)).toBe("mth");
    expect(dayTypeForDate(friday)).toBe("friday");
  });
});

describe("usualScheduleForDate", () => {
  const doctors = [
    doctor("b", { sortOrder: 2 }),
    doctor("a", { sortOrder: 1, usualDays: [1, 1, 1, 0.5, 1] }),
    doctor("gone", { sortOrder: 3, lastDay: "2026-12-10" }),
    doctor("new", { sortOrder: 4, firstDay: "2027-07-01" }),
  ];

  it("uses each active doctor's usual weekday", () => {
    expect(usualScheduleForDate(doctors, monday)).toEqual({ a: 1, b: 1 });
    expect(usualScheduleForDate(doctors, friday)).toEqual({ a: 1, b: 0 });
    expect(usualScheduleForDate(doctors, "2027-01-07")).toEqual({
      a: 0.5,
      b: 1,
    });
  });

  it("schedules nobody on a weekend", () => {
    expect(sumFractions(usualScheduleForDate(doctors, saturday))).toBe(0);
  });

  it("leaves out doctors outside their working range", () => {
    expect(Object.keys(usualScheduleForDate(doctors, monday))).toEqual([
      "a",
      "b",
    ]);
    expect(Object.keys(usualScheduleForDate(doctors, "2027-07-05"))).toEqual([
      "a",
      "b",
      "new",
    ]);
    // The last day itself still counts.
    expect(
      Object.keys(usualScheduleForDate(doctors, "2026-12-10")),
    ).toContain("gone");
  });
});

describe("attendance for a date", () => {
  const doctors = [doctor("a", { sortOrder: 1 }), doctor("b", { sortOrder: 2 })];
  const days: DoctorDay[] = [
    { doctorId: "a", date: monday, scheduled: 1 },
    { doctorId: "b", date: monday, scheduled: 0.5 },
    { doctorId: "a", date: friday, scheduled: 1, worked: 0 },
    { doctorId: "b", date: friday, scheduled: 0, worked: 1 },
  ];

  it("pre-ticks the schedule before a day is confirmed", () => {
    expect(attendanceForDate(doctors, days, monday)).toEqual({ a: 1, b: 0.5 });
  });

  it("shows what was confirmed, including a confirmed absence", () => {
    // Doctor a was scheduled but confirmed out; a worked 0 must not fall back
    // to the schedule.
    expect(attendanceForDate(doctors, days, friday)).toEqual({ a: 0, b: 1 });
    expect(scheduledForDate(doctors, days, friday)).toEqual({ a: 1, b: 0 });
  });

  it("starts everyone unticked on a date with no plan", () => {
    expect(attendanceForDate(doctors, days, saturday)).toEqual({ a: 0, b: 0 });
  });

  it("keeps a doctor with a recorded row even after their last day", () => {
    const departed = doctor("gone", { sortOrder: 3, lastDay: "2026-12-31" });
    const withRow: DoctorDay[] = [
      ...days,
      { doctorId: "gone", date: monday, scheduled: 1, worked: 1 },
    ];

    expect(
      doctorsForDate([...doctors, departed], withRow, monday).map((d) => d.id),
    ).toEqual(["a", "b", "gone"]);
    expect(
      doctorsForDate([...doctors, departed], withRow, friday).map((d) => d.id),
    ).toEqual(["a", "b"]);
  });
});

describe("unconfirmedEntryDates", () => {
  it("lists entered days that still need attendance confirmed", () => {
    expect(
      unconfirmedEntryDates(
        ["2027-01-06", "2027-01-04", "2027-01-05", "2027-01-09"],
        [
          { date: "2027-01-04", attendanceConfirmed: true },
          { date: "2027-01-05", attendanceConfirmed: false },
          { date: "2027-01-06" },
          // 2027-01-07 is scheduled but has no production: not our concern.
          { date: "2027-01-07" },
        ],
      ),
      // 01-09 has production but no schedule row at all.
    ).toEqual(["2027-01-05", "2027-01-06", "2027-01-09"]);
  });

  it("is empty when every entered day is confirmed", () => {
    expect(
      unconfirmedEntryDates(
        ["2027-01-04"],
        [{ date: "2027-01-04", attendanceConfirmed: true }],
      ),
    ).toEqual([]);
  });
});

describe("workedDays", () => {
  it("counts only confirmed attendance, with half days as halves", () => {
    const days: DoctorDay[] = [
      { doctorId: "a", date: "2027-01-04", scheduled: 1, worked: 1 },
      { doctorId: "a", date: "2027-01-05", scheduled: 1, worked: 0.5 },
      { doctorId: "a", date: "2027-01-06", scheduled: 1, worked: 0 },
      // Scheduled but not confirmed yet.
      { doctorId: "a", date: "2027-01-07", scheduled: 1 },
      { doctorId: "b", date: "2027-01-04", scheduled: 1, worked: 1 },
    ];

    expect(workedDays(days, "a")).toBe(1.5);
  });
});
