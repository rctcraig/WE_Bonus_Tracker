// Goals in force = the original budget plus its logged adjustments. Pure
// helpers shared by the data layer, the server actions and the tests.

import type {
  GoalAdjustment,
  GoalAdjustmentKind,
  GoalBasis,
} from "@/lib/types";

export const goalAdjustmentKinds: GoalAdjustmentKind[] = [
  "associate_step_up",
  "contract_change",
  "correction",
  "other",
];

export const goalAdjustmentKindLabels: Record<GoalAdjustmentKind, string> = {
  associate_step_up: "Associate step-up",
  contract_change: "Contract-day change",
  correction: "Correction",
  other: "Other",
};

export function isGoalAdjustmentKind(value: unknown): value is GoalAdjustmentKind {
  return goalAdjustmentKinds.includes(value as GoalAdjustmentKind);
}

// Total adjustment for one month on one basis.
export function adjustmentTotal(
  adjustments: Pick<GoalAdjustment, "month" | "basis" | "amount">[],
  month: string,
  basis: GoalBasis,
) {
  // Summed in cents so repeated adjustments cannot drift by fractions.
  const cents = adjustments
    .filter((item) => item.month === month && item.basis === basis)
    .reduce((sum, item) => sum + Math.round(item.amount * 100), 0);

  return cents / 100;
}

export function goalInForce(base: number, adjustment: number) {
  return Math.round((base + adjustment) * 100) / 100;
}

// Every month from one "YYYY-MM" through another, inclusive.
export function monthRange(from: string, to: string) {
  const months: string[] = [];
  let [year, month] = from.split("-").map(Number);
  const [endYear, endMonth] = to.split("-").map(Number);

  while (year < endYear || (year === endYear && month <= endMonth)) {
    months.push(`${year}-${String(month).padStart(2, "0")}`);
    month += 1;

    if (month > 12) {
      month = 1;
      year += 1;
    }
  }

  return months;
}

export type PlannedAdjustment = {
  month: string;
  basis: GoalBasis;
  amount: number;
};

type MonthGoals = {
  month: string;
  closed: boolean;
  // Goals in force today, before the new adjustment.
  staffGoal: number;
  masterGoal?: number;
};

// Works out the rows an adjustment would add, or why it cannot be recorded.
export function planAdjustment(input: {
  months: string[];
  bases: GoalBasis[];
  amount: number;
  goals: MonthGoals[];
  lockedYears: string[];
}): { ok: true; rows: PlannedAdjustment[] } | { ok: false; message: string } {
  if (input.months.length === 0) {
    return { ok: false, message: "Choose at least one month." };
  }

  if (input.bases.length === 0) {
    return { ok: false, message: "Choose which goal to adjust." };
  }

  if (!Number.isFinite(input.amount) || input.amount === 0) {
    return { ok: false, message: "Enter an amount other than zero." };
  }

  const rows: PlannedAdjustment[] = [];

  for (const month of input.months) {
    const goal = input.goals.find((item) => item.month === month);

    if (!goal) {
      return { ok: false, message: `${month} is not set up.` };
    }

    if (!input.lockedYears.includes(month.slice(0, 4))) {
      return {
        ok: false,
        message: `Goals for ${month.slice(0, 4)} are not locked yet. Until they are, change a goal directly in Setup.`,
      };
    }

    if (goal.closed) {
      return {
        ok: false,
        message: `${month} is closed. Reopen it before adjusting its goal.`,
      };
    }

    for (const basis of input.bases) {
      const current = basis === "staff" ? goal.staffGoal : goal.masterGoal;

      if (current === undefined) {
        return {
          ok: false,
          message: `${month} has no master goal to adjust.`,
        };
      }

      if (current + input.amount < 0) {
        return {
          ok: false,
          message: `That would take the ${basis} goal for ${month} below zero.`,
        };
      }

      rows.push({ month, basis, amount: input.amount });
    }
  }

  return { ok: true, rows };
}
