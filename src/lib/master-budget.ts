// The practice runs on two budgets. The staff goal sets the bonus; the master
// goal is S1P's board budget, tracked beside it. These helpers compare the same
// production against both, over only the months that have a master goal, so
// the two percentages always describe the same stretch of time.

export type BudgetMonth = {
  month: string;
  staffGoal: number;
  masterGoal?: number;
  actual: number;
  // Actual for a finished month; actual plus remaining schedule for the open one.
  forecast: number;
};

export type TrackedBudgetMonth = BudgetMonth & { masterGoal: number };

export function pctOf(value: number, goal: number) {
  return goal > 0 ? (value / goal) * 100 : 0;
}

export function hasMasterGoal(month: BudgetMonth): month is TrackedBudgetMonth {
  return typeof month.masterGoal === "number";
}

export function summarizeMasterBudget(months: BudgetMonth[]) {
  const tracked = months.filter(hasMasterGoal);

  if (tracked.length === 0) {
    return undefined;
  }

  const total = (pick: (month: TrackedBudgetMonth) => number) =>
    tracked.reduce((sum, month) => sum + pick(month), 0);
  const staffGoal = total((month) => month.staffGoal);
  const masterGoal = total((month) => month.masterGoal);
  const actual = total((month) => month.actual);
  const forecast = total((month) => month.forecast);

  return {
    months: tracked,
    // Months in the period with no master goal entered; they are left out of
    // every figure here rather than counted against a goal of zero.
    missingMonths: months.length - tracked.length,
    staffGoal,
    masterGoal,
    actual,
    forecast,
    pctOfStaff: pctOf(actual, staffGoal),
    pctOfMaster: pctOf(actual, masterGoal),
    forecastPctOfStaff: pctOf(forecast, staffGoal),
    forecastPctOfMaster: pctOf(forecast, masterGoal),
    varianceToStaff: actual - staffGoal,
    varianceToMaster: actual - masterGoal,
    forecastVarianceToStaff: forecast - staffGoal,
    forecastVarianceToMaster: forecast - masterGoal,
    // How much more the master budget asks for than the staff goal.
    budgetGap: masterGoal - staffGoal,
  };
}

export type MasterBudgetSummary = NonNullable<
  ReturnType<typeof summarizeMasterBudget>
>;
