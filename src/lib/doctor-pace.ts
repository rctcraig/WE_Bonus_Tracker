// How each doctor's days worked compare with their contract, part-way through
// a year. Pure, so it is shared by the page and the tests.

import { sortDoctors, weekdayOf } from "@/lib/doctor-days";
import type { Doctor, DoctorDay } from "@/lib/types";

function addDays(date: string, days: number) {
  const next = new Date(`${date}T12:00:00`);
  next.setDate(next.getDate() + days);

  return [
    next.getFullYear(),
    String(next.getMonth() + 1).padStart(2, "0"),
    String(next.getDate()).padStart(2, "0"),
  ].join("-");
}

// Monday-Friday days from one date through another, inclusive.
export function weekdaysBetween(from: string, to: string) {
  let count = 0;

  for (let date = from; date <= to; date = addDays(date, 1)) {
    const weekday = weekdayOf(date);

    if (weekday >= 1 && weekday <= 5) {
      count += 1;
    }
  }

  return count;
}

export type DoctorPace = {
  doctor: Doctor;
  // Undefined when no contracted days are entered for the year.
  contracted?: number;
  // Confirmed days only.
  worked: number;
  // Scheduled in Setup but not yet confirmed.
  scheduledAhead: number;
  // The contract spread evenly over the weekdays the doctor is here this
  // year, counted through the as-of date.
  expectedToDate?: number;
  // Worked minus expected: positive is ahead of contract pace.
  difference?: number;
};

export function doctorPaces(
  doctors: Doctor[],
  days: DoctorDay[],
  year: string,
): { asOf?: string; paces: DoctorPace[] } {
  const yearDays = days.filter((day) => day.date.startsWith(year));
  // Pace is measured through the last day anyone has confirmed attendance.
  const asOf = yearDays
    .filter((day) => day.worked !== undefined)
    .map((day) => day.date)
    .sort()
    .at(-1);
  const paces = sortDoctors(doctors)
    .filter(
      (doctor) =>
        doctor.contractedDays[year] !== undefined ||
        yearDays.some((day) => day.doctorId === doctor.id),
    )
    .map((doctor): DoctorPace => {
      const own = yearDays.filter((day) => day.doctorId === doctor.id);
      const worked = own.reduce<number>(
        (sum, day) => sum + (day.worked ?? 0),
        0,
      );
      const scheduledAhead = own.reduce<number>(
        (sum, day) => sum + (day.worked === undefined ? day.scheduled : 0),
        0,
      );
      const contracted = doctor.contractedDays[year];

      if (contracted === undefined || !asOf) {
        return { doctor, contracted, worked, scheduledAhead };
      }

      const start =
        doctor.firstDay && doctor.firstDay > `${year}-01-01`
          ? doctor.firstDay
          : `${year}-01-01`;
      const end =
        doctor.lastDay && doctor.lastDay < `${year}-12-31`
          ? doctor.lastDay
          : `${year}-12-31`;
      const through = asOf < end ? asOf : end;
      const totalWeekdays = start <= end ? weekdaysBetween(start, end) : 0;
      const elapsedWeekdays =
        start <= through ? weekdaysBetween(start, through) : 0;
      const expectedToDate =
        totalWeekdays > 0 ? contracted * (elapsedWeekdays / totalWeekdays) : 0;

      return {
        doctor,
        contracted,
        worked,
        scheduledAhead,
        expectedToDate,
        difference: worked - expectedToDate,
      };
    });

  return { asOf, paces };
}
