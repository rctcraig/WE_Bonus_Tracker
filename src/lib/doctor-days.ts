// Pure helpers for doctor-by-doctor scheduling and attendance. No database or
// React here, so the same rules run in Setup, Entry, the server actions and
// the tests.

import type {
  DayType,
  Doctor,
  DoctorDay,
  DoctorFraction,
  ScheduleDay,
} from "@/lib/types";

// Per-doctor values keyed by doctor id.
export type DoctorFractions = Record<string, DoctorFraction>;

export function isDoctorFraction(value: unknown): value is DoctorFraction {
  return value === 0 || value === 0.5 || value === 1;
}

export function toDoctorFraction(value: unknown): DoctorFraction {
  const number = Number(value);

  return isDoctorFraction(number) ? number : 0;
}

// 0 = Sunday ... 6 = Saturday. Parsed at noon so the weekday never shifts with
// the viewer's timezone.
export function weekdayOf(date: string) {
  return new Date(`${date}T12:00:00`).getDay();
}

export function dayTypeForDate(date: string): DayType {
  return weekdayOf(date) === 5 ? "friday" : "mth";
}

export function isDoctorActiveOn(doctor: Doctor, date: string) {
  return (
    (!doctor.firstDay || date >= doctor.firstDay) &&
    (!doctor.lastDay || date <= doctor.lastDay)
  );
}

export function sortDoctors(doctors: Doctor[]) {
  return [...doctors].sort(
    (a, b) =>
      a.sortOrder - b.sortOrder || a.shortName.localeCompare(b.shortName),
  );
}

export function activeDoctorsOn(doctors: Doctor[], date: string) {
  return sortDoctors(doctors).filter((doctor) =>
    isDoctorActiveOn(doctor, date),
  );
}

// What a doctor usually works on that date's weekday; nothing on weekends or
// outside their working range.
export function usualFraction(doctor: Doctor, date: string): DoctorFraction {
  const weekday = weekdayOf(date);

  if (weekday < 1 || weekday > 5 || !isDoctorActiveOn(doctor, date)) {
    return 0;
  }

  return doctor.usualDays[weekday - 1];
}

export function usualScheduleForDate(
  doctors: Doctor[],
  date: string,
): DoctorFractions {
  return Object.fromEntries(
    activeDoctorsOn(doctors, date).map((doctor) => [
      doctor.id,
      usualFraction(doctor, date),
    ]),
  );
}

export function sumFractions(fractions: DoctorFractions) {
  return Object.values(fractions).reduce<number>(
    (sum, value) => sum + value,
    0,
  );
}

// The doctors to show for a date: everyone active that day, plus anyone who
// already has a row for it (so a recorded day never hides a doctor whose
// working range was edited afterwards).
export function doctorsForDate(
  doctors: Doctor[],
  days: DoctorDay[],
  date: string,
) {
  const withRows = new Set(
    days.filter((day) => day.date === date).map((day) => day.doctorId),
  );

  return sortDoctors(doctors).filter(
    (doctor) => isDoctorActiveOn(doctor, date) || withRows.has(doctor.id),
  );
}

// The plan for a date, from Setup.
export function scheduledForDate(
  doctors: Doctor[],
  days: DoctorDay[],
  date: string,
): DoctorFractions {
  const byDoctor = new Map(
    days.filter((day) => day.date === date).map((day) => [day.doctorId, day]),
  );

  return Object.fromEntries(
    doctorsForDate(doctors, days, date).map((doctor) => [
      doctor.id,
      byDoctor.get(doctor.id)?.scheduled ?? 0,
    ]),
  );
}

// Who to pre-tick when confirming a date: what was already confirmed, or else
// what was scheduled.
export function attendanceForDate(
  doctors: Doctor[],
  days: DoctorDay[],
  date: string,
): DoctorFractions {
  const byDoctor = new Map(
    days.filter((day) => day.date === date).map((day) => [day.doctorId, day]),
  );

  return Object.fromEntries(
    doctorsForDate(doctors, days, date).map((doctor) => {
      const day = byDoctor.get(doctor.id);

      return [doctor.id, day?.worked ?? day?.scheduled ?? 0];
    }),
  );
}

// Entered production days whose attendance still needs confirming. A date
// with no schedule row counts as unconfirmed.
export function unconfirmedEntryDates(
  entryDates: string[],
  scheduledDays: Pick<ScheduleDay, "date" | "attendanceConfirmed">[],
) {
  const confirmed = new Set(
    scheduledDays
      .filter((day) => day.attendanceConfirmed)
      .map((day) => day.date),
  );

  return [...new Set(entryDates)]
    .filter((date) => !confirmed.has(date))
    .sort();
}

// Days a doctor has worked, counted only from confirmed attendance.
export function workedDays(days: DoctorDay[], doctorId: string) {
  return days
    .filter((day) => day.doctorId === doctorId)
    .reduce<number>((sum, day) => sum + (day.worked ?? 0), 0);
}
