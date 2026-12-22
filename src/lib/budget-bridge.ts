// Splits a month's variance to budget into its two causes: how many doctor-days
// were worked, and how much each one produced.
//
// Both budgets assume the same production per doctor-day and differ only in
// how many days they assume, so one productivity effect explains both, and
// each budget gets its own days effect:
//
//   production - goal = productivity effect + days effect
//   productivity effect = production - target rate x days worked
//   days effect         = (days worked - days the goal implies) x target rate
//
// Friday doctor-days produce less than Monday-Thursday ones, so days are
// counted in Monday-Thursday equivalents: a Friday counts as the ratio of the
// two target rates (a bit over half a day).

import { adjustedProduction } from "@/lib/format";
import type { MonthPlan, ProductionEntry } from "@/lib/types";

// The budget's production per doctor-day for a year.
export type BudgetRates = {
  mth: number;
  friday: number;
};

export type DoctorDayCount = {
  mth: number;
  friday: number;
};

export type BridgeInput = {
  month: string;
  // Actual production, or the forecast for a month still in progress.
  production: number;
  doctorDays: DoctorDayCount;
  staffGoal: number;
  masterGoal?: number;
};

type BudgetSide = {
  goal: number;
  // Equivalent doctor-days the goal pays for at the target rate.
  impliedDays: number;
  // Days worked beyond (positive) or short of (negative) that.
  daysDifference: number;
  daysEffect: number;
  variance: number;
};

export type BridgeMonth = {
  month: string;
  production: number;
  doctorDays: DoctorDayCount;
  equivalentDays: number;
  // Production per equivalent doctor-day, comparable to the Mon-Thu target.
  rate: number;
  rateEffect: number;
  staff: BudgetSide;
  master?: BudgetSide;
};

export function hasBudgetRates(
  rates: BudgetRates | undefined,
): rates is BudgetRates {
  return Boolean(rates && rates.mth > 0 && rates.friday >= 0);
}

export function equivalentDoctorDays(days: DoctorDayCount, rates: BudgetRates) {
  return days.mth + days.friday * (rates.friday / rates.mth);
}

// Doctor-days behind a month's production. "worked" counts only days that have
// a production entry; "forecast" adds the days still scheduled, for a month in
// progress.
export function doctorDaysForMonth(
  plan: MonthPlan | undefined,
  entryDates: string[],
  mode: "worked" | "forecast",
): DoctorDayCount {
  const entered = new Set(entryDates);
  const count = { mth: 0, friday: 0 };

  for (const day of plan?.scheduledDays ?? []) {
    if (mode === "forecast" || entered.has(day.date)) {
      count[day.dayType] += day.doctors;
    }
  }

  return count;
}

function budgetSide(
  goal: number,
  production: number,
  equivalentDays: number,
  rates: BudgetRates,
): BudgetSide {
  const impliedDays = goal / rates.mth;
  const daysDifference = equivalentDays - impliedDays;

  return {
    goal,
    impliedDays,
    daysDifference,
    daysEffect: daysDifference * rates.mth,
    variance: production - goal,
  };
}

// Undefined when the month has no doctor-days on record (for example a month
// imported as a single total), since there is nothing to divide by.
export function bridgeMonth(
  input: BridgeInput,
  rates: BudgetRates,
): BridgeMonth | undefined {
  const equivalentDays = equivalentDoctorDays(input.doctorDays, rates);

  if (equivalentDays <= 0) {
    return undefined;
  }

  return {
    month: input.month,
    production: input.production,
    doctorDays: input.doctorDays,
    equivalentDays,
    rate: input.production / equivalentDays,
    rateEffect: input.production - rates.mth * equivalentDays,
    staff: budgetSide(input.staffGoal, input.production, equivalentDays, rates),
    master:
      typeof input.masterGoal === "number"
        ? budgetSide(input.masterGoal, input.production, equivalentDays, rates)
        : undefined,
  };
}

function totalSide(
  sides: BudgetSide[],
  production: number,
  equivalentDays: number,
  rates: BudgetRates,
) {
  return budgetSide(
    sides.reduce((sum, side) => sum + side.goal, 0),
    production,
    equivalentDays,
    rates,
  );
}

// Totals over a set of months. Every effect is additive, so these equal the
// sum of the monthly figures.
export function summarizeBridge(months: BridgeMonth[], rates: BudgetRates) {
  if (months.length === 0) {
    return undefined;
  }

  const sum = (pick: (month: BridgeMonth) => number, list = months) =>
    list.reduce((total, month) => total + pick(month), 0);
  const production = sum((month) => month.production);
  const equivalentDays = sum((month) => month.equivalentDays);
  // The master side only covers months that have a master goal, so its own
  // production and days are totalled over just those months.
  const masterMonths = months.filter((month) => month.master);
  const masterProduction = sum((month) => month.production, masterMonths);
  const masterDays = sum((month) => month.equivalentDays, masterMonths);

  return {
    months: months.length,
    production,
    doctorDays: {
      mth: sum((month) => month.doctorDays.mth),
      friday: sum((month) => month.doctorDays.friday),
    },
    equivalentDays,
    rate: production / equivalentDays,
    rateEffect: production - rates.mth * equivalentDays,
    staff: totalSide(
      months.map((month) => month.staff),
      production,
      equivalentDays,
      rates,
    ),
    master:
      masterMonths.length > 0
        ? {
            ...totalSide(
              masterMonths.flatMap((month) =>
                month.master ? [month.master] : [],
              ),
              masterProduction,
              masterDays,
              rates,
            ),
            months: masterMonths.length,
            rateEffect: masterProduction - rates.mth * masterDays,
          }
        : undefined,
  };
}

export type BridgeSummary = NonNullable<ReturnType<typeof summarizeBridge>>;

// What a year actually produced per doctor-day, by day type, from the days
// that have both a production entry and a doctor count. A reference point
// when setting the next year's budget rates.
export function actualRatesForYear(
  plans: MonthPlan[],
  entries: ProductionEntry[],
  year: string,
): Partial<BudgetRates> {
  const entryByDate = new Map(entries.map((entry) => [entry.date, entry]));
  const totals = {
    mth: { production: 0, days: 0 },
    friday: { production: 0, days: 0 },
  };

  for (const plan of plans) {
    if (!plan.month.startsWith(year)) {
      continue;
    }

    for (const day of plan.scheduledDays) {
      const entry = entryByDate.get(day.date);

      if (entry && day.doctors > 0) {
        totals[day.dayType].production += adjustedProduction(entry);
        totals[day.dayType].days += day.doctors;
      }
    }
  }

  return {
    mth: totals.mth.days > 0 ? totals.mth.production / totals.mth.days : undefined,
    friday:
      totals.friday.days > 0
        ? totals.friday.production / totals.friday.days
        : undefined,
  };
}
