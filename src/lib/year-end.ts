// The year-end report: what the practice and each doctor actually did, from
// daily entries and confirmed attendance. These are the figures next year's
// budget starts from. Pure: no database.

import { summarizeMonth } from "@/lib/bonus-calculations";
import {
  dayTypeForDate,
  sortDoctors,
  unconfirmedEntryDates,
} from "@/lib/doctor-days";
import { adjustedProduction } from "@/lib/format";
import type {
  DayType,
  Doctor,
  DoctorDay,
  MonthPlan,
  MonthlyGoal,
  ProductionEntry,
} from "@/lib/types";

type ByDayType = { mth: number; friday: number };

export type YearEndMonth = {
  month: string;
  label: string;
  closed: boolean;
  tracksDoctors: boolean;
  // The scoreboard figure: the official number once closed, entries before.
  production: number;
  // Daily entries split by the kind of day they fell on. `unscheduled` is
  // production entered on a date with no schedule row, which has no doctor
  // count and so is left out of the per-doctor-day rates.
  entryProduction: ByDayType & { unscheduled: number };
  // Doctor-days and working days behind those entries.
  doctorDays: ByDayType;
  workdays: ByDayType;
  entryDays: number;
  // Entered days whose doctors are not confirmed (doctor-planned months only).
  unconfirmedDays: number;
};

export function yearEndMonths(
  goals: MonthlyGoal[],
  plans: MonthPlan[],
  entries: ProductionEntry[],
  year: string,
): YearEndMonth[] {
  return goals
    .filter((goal) => goal.month.startsWith(year))
    .map((goal) => {
      const plan = plans.find((item) => item.month === goal.month);
      const monthEntries = entries.filter((entry) =>
        entry.date.startsWith(goal.month),
      );
      const dayByDate = new Map(
        (plan?.scheduledDays ?? []).map((day) => [day.date, day]),
      );
      const entryProduction = { mth: 0, friday: 0, unscheduled: 0 };
      const doctorDays = { mth: 0, friday: 0 };
      const workdays = { mth: 0, friday: 0 };

      for (const entry of monthEntries) {
        const day = dayByDate.get(entry.date);

        if (!day) {
          entryProduction.unscheduled += adjustedProduction(entry);
          continue;
        }

        entryProduction[day.dayType] += adjustedProduction(entry);
        doctorDays[day.dayType] += day.doctors;
        workdays[day.dayType] += 1;
      }

      return {
        month: goal.month,
        label: goal.label,
        closed: goal.closed,
        tracksDoctors: plan?.tracksDoctors ?? false,
        production: summarizeMonth(goal, plan, monthEntries).actual,
        entryProduction,
        doctorDays,
        workdays,
        entryDays: monthEntries.length,
        unconfirmedDays: plan?.tracksDoctors
          ? unconfirmedEntryDates(
              monthEntries.map((entry) => entry.date),
              plan.scheduledDays,
            ).length
          : 0,
      };
    });
}

function rate(production: number, days: number) {
  return days > 0 ? production / days : undefined;
}

export function yearEndTotals(months: YearEndMonth[]) {
  const sum = (pick: (month: YearEndMonth) => number) =>
    months.reduce((total, month) => total + pick(month), 0);
  const entryProduction = {
    mth: sum((month) => month.entryProduction.mth),
    friday: sum((month) => month.entryProduction.friday),
    unscheduled: sum((month) => month.entryProduction.unscheduled),
  };
  const doctorDays = {
    mth: sum((month) => month.doctorDays.mth),
    friday: sum((month) => month.doctorDays.friday),
  };
  const workdays = {
    mth: sum((month) => month.workdays.mth),
    friday: sum((month) => month.workdays.friday),
  };
  const withEntries = months.filter((month) => month.entryDays > 0);

  return {
    months: months.length,
    closedMonths: months.filter((month) => month.closed).length,
    // Months that have production but no daily entries behind it (imported as
    // a single total), so they contribute nothing to the rates below.
    monthsWithoutDailyDetail: months.filter(
      (month) => month.entryDays === 0 && month.production > 0,
    ).length,
    headcountMonths: withEntries.filter((month) => !month.tracksDoctors)
      .length,
    unconfirmedDays: sum((month) => month.unconfirmedDays),
    production: sum((month) => month.production),
    entryProduction,
    doctorDays,
    workdays,
    // Production per doctor-day, by kind of day.
    rates: {
      mth: rate(entryProduction.mth, doctorDays.mth),
      friday: rate(entryProduction.friday, doctorDays.friday),
    },
    // Average doctors working per day.
    averageDoctors: {
      mth: rate(doctorDays.mth, workdays.mth),
      friday: rate(doctorDays.friday, workdays.friday),
    },
  };
}

export type YearEndTotals = ReturnType<typeof yearEndTotals>;

export type DoctorYearEnd = {
  doctor: Doctor;
  contracted?: number;
  // Confirmed days only.
  worked: ByDayType & { total: number };
  // Worked minus contracted, once a contract is entered.
  beyondContract?: number;
  // On confirmed days: what Setup had scheduled, days scheduled but not
  // worked, and days worked beyond the schedule.
  scheduled: number;
  outWhenScheduled: number;
  addedDays: number;
  halfDays: number;
  // Scheduled days whose attendance was never confirmed.
  unconfirmedScheduled: number;
};

export function doctorYearEnd(
  doctors: Doctor[],
  days: DoctorDay[],
  // Day type per date from the schedule; dates not in it fall back to the
  // weekday.
  dayTypeByDate: Map<string, DayType>,
  year: string,
): DoctorYearEnd[] {
  const yearDays = days.filter((day) => day.date.startsWith(year));

  return sortDoctors(doctors)
    .filter(
      (doctor) =>
        doctor.contractedDays[year] !== undefined ||
        yearDays.some((day) => day.doctorId === doctor.id),
    )
    .map((doctor) => {
      const worked = { mth: 0, friday: 0, total: 0 };
      let scheduled = 0;
      let outWhenScheduled = 0;
      let addedDays = 0;
      let halfDays = 0;
      let unconfirmedScheduled = 0;

      for (const day of yearDays) {
        if (day.doctorId !== doctor.id) {
          continue;
        }

        if (day.worked === undefined) {
          unconfirmedScheduled += day.scheduled;
          continue;
        }

        const type = dayTypeByDate.get(day.date) ?? dayTypeForDate(day.date);
        worked[type] += day.worked;
        worked.total += day.worked;
        scheduled += day.scheduled;
        outWhenScheduled += Math.max(day.scheduled - day.worked, 0);
        addedDays += Math.max(day.worked - day.scheduled, 0);
        halfDays += day.worked === 0.5 ? 1 : 0;
      }

      const contracted = doctor.contractedDays[year];

      return {
        doctor,
        contracted,
        worked,
        beyondContract:
          contracted === undefined ? undefined : worked.total - contracted,
        scheduled,
        outWhenScheduled,
        addedDays,
        halfDays,
        unconfirmedScheduled,
      };
    });
}
