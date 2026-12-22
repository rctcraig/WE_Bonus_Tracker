// Turns a doctor's private figures into the month-by-month and year-to-date
// view on "My numbers", next to group figures every doctor can already see.
// Pure: no database, no session.

export type MyMonthInput = {
  month: string;
  label: string;
  // Practice-wide figures for the month.
  groupProduction: number;
  groupDoctorDays: number;
  staffGoal: number;
  masterGoal?: number;
  // The doctor's own confirmed days worked in the month.
  myDays: number;
};

export type MyMonthRow = MyMonthInput & {
  // Undefined when nothing has been entered for the month.
  myProduction?: number;
  // Where the figure came from: a month total overrides the daily sum.
  source?: "month total" | "daily";
  dailyDaysEntered: number;
  myPerDay?: number;
  groupPerDoctorDay?: number;
  shareOfGroup?: number;
};

export function buildMyMonths(
  months: MyMonthInput[],
  daily: { date: string; amount: number }[],
  monthly: { month: string; amount: number }[],
): MyMonthRow[] {
  const monthTotal = new Map(monthly.map((row) => [row.month, row.amount]));

  return months.map((month) => {
    const days = daily.filter((row) => row.date.startsWith(month.month));
    const total = monthTotal.get(month.month);
    const myProduction =
      total ??
      (days.length > 0
        ? days.reduce((sum, row) => sum + row.amount, 0)
        : undefined);

    return {
      ...month,
      myProduction,
      source:
        total !== undefined
          ? "month total"
          : days.length > 0
            ? "daily"
            : undefined,
      dailyDaysEntered: days.length,
      myPerDay:
        myProduction !== undefined && month.myDays > 0
          ? myProduction / month.myDays
          : undefined,
      groupPerDoctorDay:
        month.groupDoctorDays > 0
          ? month.groupProduction / month.groupDoctorDays
          : undefined,
      shareOfGroup:
        myProduction !== undefined && month.groupProduction > 0
          ? (myProduction / month.groupProduction) * 100
          : undefined,
    };
  });
}

function goalProgress(
  annualGoal: number | undefined,
  production: number,
  // Each month's share of the year, taken from the practice's own monthly
  // goals so a personal goal follows the same seasonal shape.
  yearWeights: number[],
  weightsToDate: number[],
) {
  const yearTotal = yearWeights.reduce((sum, weight) => sum + weight, 0);

  if (annualGoal === undefined || yearTotal <= 0) {
    return undefined;
  }

  const goalToDate =
    annualGoal *
    (weightsToDate.reduce((sum, weight) => sum + weight, 0) / yearTotal);

  return {
    annualGoal,
    goalToDate,
    pct: goalToDate > 0 ? (production / goalToDate) * 100 : 0,
    variance: production - goalToDate,
    pctOfYear: annualGoal > 0 ? (production / annualGoal) * 100 : 0,
  };
}

export function summarizeMyYear(
  rows: MyMonthRow[],
  goals: { staffGoal?: number; masterGoal?: number } | undefined,
) {
  const entered = rows.filter((row) => row.myProduction !== undefined);
  const production = entered.reduce(
    (sum, row) => sum + (row.myProduction ?? 0),
    0,
  );
  // Per-day and share figures only use months where both sides exist, so the
  // comparison is like for like.
  const withDays = entered.filter((row) => row.myDays > 0);
  const myDays = withDays.reduce((sum, row) => sum + row.myDays, 0);
  const productionWithDays = withDays.reduce(
    (sum, row) => sum + (row.myProduction ?? 0),
    0,
  );
  const withGroupDays = entered.filter((row) => row.groupDoctorDays > 0);
  const groupProduction = entered.reduce(
    (sum, row) => sum + row.groupProduction,
    0,
  );
  // Goals are measured through the latest month with a figure, so a skipped
  // month in between counts against the goal instead of vanishing.
  const lastEnteredMonth = entered.at(-1)?.month;
  const toDate = lastEnteredMonth
    ? rows.filter((row) => row.month <= lastEnteredMonth)
    : [];
  // Without master goals for every month, fall back to the staff goal's shape.
  const allHaveMaster = rows.every((row) => row.masterGoal !== undefined);
  const masterWeight = (row: MyMonthRow) =>
    allHaveMaster ? (row.masterGoal ?? 0) : row.staffGoal;

  return {
    monthsEntered: entered.length,
    throughLabel: entered.at(-1)?.label,
    production,
    myDays,
    myPerDay: myDays > 0 ? productionWithDays / myDays : undefined,
    groupPerDoctorDay:
      withGroupDays.length > 0
        ? withGroupDays.reduce((sum, row) => sum + row.groupProduction, 0) /
          withGroupDays.reduce((sum, row) => sum + row.groupDoctorDays, 0)
        : undefined,
    shareOfGroup:
      groupProduction > 0 ? (production / groupProduction) * 100 : undefined,
    staffGoal: goalProgress(
      goals?.staffGoal,
      production,
      rows.map((row) => row.staffGoal),
      toDate.map((row) => row.staffGoal),
    ),
    masterGoal: goalProgress(
      goals?.masterGoal,
      production,
      rows.map(masterWeight),
      toDate.map(masterWeight),
    ),
  };
}

export type MyYearSummary = ReturnType<typeof summarizeMyYear>;

// The Monday-Friday dates of a month, plus any other dates that already have
// a figure or a worked day, in order.
export function entryDatesForMonth(month: string, extraDates: string[]) {
  const [year, monthNumber] = month.split("-").map(Number);
  const lastDay = new Date(year, monthNumber, 0).getDate();
  const dates = new Set(
    extraDates.filter((date) => date.startsWith(`${month}-`)),
  );

  for (let day = 1; day <= lastDay; day += 1) {
    const weekday = new Date(year, monthNumber - 1, day, 12).getDay();

    if (weekday >= 1 && weekday <= 5) {
      dates.add(`${month}-${String(day).padStart(2, "0")}`);
    }
  }

  return [...dates].sort();
}
