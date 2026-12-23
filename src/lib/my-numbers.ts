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

export type MyFigureSource = "official" | "month total" | "daily";

export type MyMonthRow = MyMonthInput & {
  // Undefined when nothing has been entered for the month.
  myProduction?: number;
  // Where the figure came from. S1P's official figure wins, then the doctor's
  // own month total, then the sum of their daily figures.
  source?: MyFigureSource;
  // True for a month that is still running on daily figures alone: a running
  // total, not yet a month to judge against a goal or last year.
  inProgress: boolean;
  dailyDaysEntered: number;
  myPerDay?: number;
  groupPerDoctorDay?: number;
  shareOfGroup?: number;
};

export function buildMyMonths(
  months: MyMonthInput[],
  daily: { date: string; amount: number }[],
  monthly: { month: string; amount: number }[],
  // S1P's official figures for this doctor, entered by an admin.
  official: { month: string; amount: number }[] = [],
  // The calendar month today, "YYYY-MM". Without it no month is in progress.
  currentMonth?: string,
): MyMonthRow[] {
  const monthTotal = new Map(monthly.map((row) => [row.month, row.amount]));
  const officialTotal = new Map(official.map((row) => [row.month, row.amount]));

  return months.map((month) => {
    const days = daily.filter((row) => row.date.startsWith(month.month));
    const final = officialTotal.get(month.month);
    const total = monthTotal.get(month.month);
    const myProduction =
      final ??
      total ??
      (days.length > 0
        ? days.reduce((sum, row) => sum + row.amount, 0)
        : undefined);
    const source: MyFigureSource | undefined =
      final !== undefined
        ? "official"
        : total !== undefined
          ? "month total"
          : days.length > 0
            ? "daily"
            : undefined;

    return {
      ...month,
      myProduction,
      source,
      inProgress:
        source === "daily" &&
        currentMonth !== undefined &&
        month.month >= currentMonth,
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
  // The year's total and goal progress count finished months only; a month
  // still running on daily figures is reported beside them, not inside them.
  const finished = entered.filter((row) => !row.inProgress);
  const running = entered.filter((row) => row.inProgress);
  const production = finished.reduce(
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
  const lastEnteredMonth = finished.at(-1)?.month;
  const toDate = lastEnteredMonth
    ? rows.filter((row) => row.month <= lastEnteredMonth)
    : [];
  // A personal goal follows the shape of the practice's monthly goals. A year
  // the practice has no (or only some) monthly goals for is spread evenly.
  const allHaveStaff = rows.every((row) => row.staffGoal > 0);
  const staffWeight = (row: MyMonthRow) => (allHaveStaff ? row.staffGoal : 1);
  // Without master goals for every month, fall back to the staff goal's shape.
  const allHaveMaster = rows.every((row) => row.masterGoal !== undefined);
  const masterWeight = (row: MyMonthRow) =>
    allHaveMaster ? (row.masterGoal ?? 0) : staffWeight(row);

  return {
    monthsEntered: finished.length,
    throughLabel: finished.at(-1)?.label,
    throughMonth: lastEnteredMonth,
    production,
    // The month still being added to, if there is one.
    inProgress:
      running.length > 0
        ? {
            label: running.map((row) => row.label).join(" and "),
            production: running.reduce(
              (sum, row) => sum + (row.myProduction ?? 0),
              0,
            ),
          }
        : undefined,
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
      rows.map(staffWeight),
      toDate.map(staffWeight),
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

// One month's share of an annual personal goal, on the same shape as the
// year's progress: the practice's monthly goals when the year has them all,
// otherwise an even twelfth.
export function goalForMonth(
  rows: MyMonthRow[],
  month: string,
  annualGoal: number | undefined,
) {
  const row = rows.find((candidate) => candidate.month === month);

  if (annualGoal === undefined || !row) {
    return undefined;
  }

  const allHaveStaff = rows.every((candidate) => candidate.staffGoal > 0);
  const total = allHaveStaff
    ? rows.reduce((sum, candidate) => sum + candidate.staffGoal, 0)
    : rows.length;

  return annualGoal * ((allHaveStaff ? row.staffGoal : 1) / total);
}

// Every finished month's figure in force across all years, for the history
// views: S1P's official figure, else the doctor's own month total, else the
// sum of their daily figures once the month is over.
export function finishedFigures(
  official: { month: string; amount: number }[],
  monthly: { month: string; amount: number }[],
  daily: { date: string; amount: number }[],
  currentMonth: string,
) {
  const figures = new Map<string, number>();

  for (const row of daily) {
    const month = row.date.slice(0, 7);

    if (month < currentMonth) {
      figures.set(month, (figures.get(month) ?? 0) + row.amount);
    }
  }

  for (const row of [...monthly, ...official]) {
    figures.set(row.month, row.amount);
  }

  return [...figures]
    .map(([month, amount]) => ({ month, amount }))
    .sort((a, b) => a.month.localeCompare(b.month));
}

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
