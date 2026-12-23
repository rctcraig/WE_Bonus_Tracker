// What a doctor's month-by-month production says once there are several years
// of it: this year against last, streaks, records, milestones and the targets
// for the month in play. Pure: no database, no session.
//
// Every function takes complete months only. A month still in progress would
// read as a bad month, so the caller leaves it out.

import { money } from "@/lib/format";

// month is "YYYY-MM".
export type MonthFigure = { month: string; amount: number };

export const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

export function monthName(month: string) {
  return MONTH_NAMES[Number(month.slice(5, 7)) - 1] ?? month;
}

export function monthYearLabel(month: string) {
  return `${monthName(month)} ${month.slice(0, 4)}`;
}

export function monthsOfYear(year: string) {
  return MONTH_NAMES.map(
    (_, index) => `${year}-${String(index + 1).padStart(2, "0")}`,
  );
}

export function shiftMonth(month: string, by: number) {
  const index = Number(month.slice(0, 4)) * 12 + Number(month.slice(5, 7)) - 1 + by;

  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, "0")}`;
}

export function sameMonthLastYear(month: string) {
  return shiftMonth(month, -12);
}

function toMap(figures: MonthFigure[]) {
  return new Map(figures.map((figure) => [figure.month, figure.amount]));
}

function sorted(figures: MonthFigure[]) {
  return [...figures].sort((a, b) => a.month.localeCompare(b.month));
}

function inYear(figures: MonthFigure[], year: string) {
  return sorted(figures).filter((figure) => figure.month.startsWith(`${year}-`));
}

function sum(figures: MonthFigure[]) {
  return figures.reduce((total, figure) => total + figure.amount, 0);
}

// The largest figure; the earliest month wins a tie, so a record has to be
// beaten, not matched.
function best(figures: MonthFigure[]): MonthFigure | undefined {
  return sorted(figures).reduce<MonthFigure | undefined>(
    (top, figure) => (!top || figure.amount > top.amount ? figure : top),
    undefined,
  );
}

export function bestMonth(figures: MonthFigure[]) {
  return best(figures);
}

// The best figure on record for one calendar month, e.g. the best November.
export function bestForCalendarMonth(figures: MonthFigure[], month: string) {
  return best(figures.filter((figure) => figure.month.slice(5) === month.slice(5)));
}

export type YearOverYear = {
  // How many months both years have a figure for.
  months: number;
  // The last of those months in the later year.
  through: string;
  current: number;
  previous: number;
  change: number;
  changePct?: number;
};

// A year against the one before, over the months both have a figure for, so a
// part year is never set against a full one.
export function yearOverYear(
  figures: MonthFigure[],
  year: string,
): YearOverYear | undefined {
  const byMonth = toMap(figures);
  const pairs = inYear(figures, year).flatMap((figure) => {
    const previous = byMonth.get(sameMonthLastYear(figure.month));

    return previous === undefined ? [] : [{ ...figure, previous }];
  });

  if (pairs.length === 0) {
    return undefined;
  }

  const current = sum(pairs);
  const previous = pairs.reduce((total, pair) => total + pair.previous, 0);

  return {
    months: pairs.length,
    through: pairs[pairs.length - 1].month,
    current,
    previous,
    change: current - previous,
    changePct: previous > 0 ? ((current - previous) / previous) * 100 : undefined,
  };
}

export type YearTotal = {
  year: string;
  total: number;
  months: number;
  average: number;
  best: MonthFigure;
  againstPriorYear?: YearOverYear;
};

export function yearTotals(figures: MonthFigure[]): YearTotal[] {
  const years = [...new Set(figures.map((figure) => figure.month.slice(0, 4)))].sort();

  return years.map((year) => {
    const own = inYear(figures, year);
    const total = sum(own);

    return {
      year,
      total,
      months: own.length,
      average: total / own.length,
      best: best(own) as MonthFigure,
      againstPriorYear: yearOverYear(figures, year),
    };
  });
}

export type MonthResult = MonthFigure & {
  previous: number;
  change: number;
  won: boolean;
};

// Each month of a year that can be set against the same month a year earlier.
export function monthResults(figures: MonthFigure[], year: string): MonthResult[] {
  const byMonth = toMap(figures);

  return inYear(figures, year).flatMap((figure) => {
    const previous = byMonth.get(sameMonthLastYear(figure.month));

    return previous === undefined
      ? []
      : [
          {
            ...figure,
            previous,
            change: figure.amount - previous,
            won: figure.amount > previous,
          },
        ];
  });
}

// Runs of months ahead of the same month a year earlier, as things stood at
// `through` (the end of the year unless given). The current run may have
// started the year before. Months that cannot be compared (no figure a year
// earlier) neither extend nor break a run.
export function streaks(
  figures: MonthFigure[],
  year: string,
  through = `${year}-12`,
) {
  const byMonth = toMap(figures);
  const comparable = sorted(figures).filter(
    (figure) =>
      byMonth.has(sameMonthLastYear(figure.month)) && figure.month <= through,
  );
  const won = (figure: MonthFigure) =>
    figure.amount > (byMonth.get(sameMonthLastYear(figure.month)) ?? Infinity);
  let current = 0;

  for (const figure of [...comparable].reverse()) {
    if (!won(figure)) {
      break;
    }

    current += 1;
  }

  let longestInYear = 0;
  let run = 0;

  for (const figure of comparable) {
    if (!figure.month.startsWith(`${year}-`)) {
      continue;
    }

    run = won(figure) ? run + 1 : 0;
    longestInYear = Math.max(longestInYear, run);
  }

  return { current, longestInYear };
}

// Running total by calendar month for a year: 12 slots, undefined before the
// first figure and after the last, so a line stops where the data stops.
export function cumulativeByMonth(figures: MonthFigure[], year: string) {
  const byMonth = toMap(figures);
  const months = monthsOfYear(year);
  const withFigure = months
    .map((month, index) => (byMonth.has(month) ? index : -1))
    .filter((index) => index >= 0);
  const first = withFigure[0];
  const last = withFigure.at(-1);
  let running = 0;

  return months.map((month, index) => {
    running += byMonth.get(month) ?? 0;

    return first !== undefined && last !== undefined && index >= first && index <= last
      ? running
      : undefined;
  });
}

export function amountsByMonth(figures: MonthFigure[], year: string) {
  const byMonth = toMap(figures);

  return monthsOfYear(year).map((month) => byMonth.get(month));
}

export type Milestone = {
  amount: number;
  // The month the running total first reached it.
  month: string;
  // The month it was reached the year before, if it was.
  previousYearMonth?: string;
};

function firstMonthReaching(figures: MonthFigure[], year: string, amount: number) {
  let running = 0;

  for (const figure of inYear(figures, year)) {
    running += figure.amount;

    if (running >= amount) {
      return figure.month;
    }
  }

  return undefined;
}

// Round-number marks in a year's running total (every $500,000 by default):
// the ones reached, when, and the next one.
export function milestones(figures: MonthFigure[], year: string, step = 500_000) {
  const total = sum(inYear(figures, year));
  const previousYear = String(Number(year) - 1);
  const reached: Milestone[] = [];

  for (let amount = step; amount <= total; amount += step) {
    reached.push({
      amount,
      month: firstMonthReaching(figures, year, amount) as string,
      previousYearMonth: firstMonthReaching(figures, previousYear, amount),
    });
  }

  const nextAmount = (Math.floor(total / step) + 1) * step;

  return {
    total,
    reached,
    next: { amount: nextAmount, remaining: nextAmount - total },
  };
}

// The twelve months ending at `through`, and the twelve before them. Only
// reported when all twelve have a figure, so it is always a full year's worth.
export function trailingTwelve(figures: MonthFigure[], through: string) {
  const byMonth = toMap(figures);
  const window = (end: string) => {
    const amounts = Array.from({ length: 12 }, (_, index) =>
      byMonth.get(shiftMonth(end, -index)),
    );

    return amounts.every((amount) => amount !== undefined)
      ? (amounts as number[]).reduce((total, amount) => total + amount, 0)
      : undefined;
  };
  const total = window(through);

  if (total === undefined) {
    return undefined;
  }

  const previousTotal = window(shiftMonth(through, -12));

  return {
    through,
    total,
    average: total / 12,
    previousTotal,
    change: previousTotal === undefined ? undefined : total - previousTotal,
  };
}

// Where the year lands if the rest of it goes like last year, scaled by how
// this year has run against last year so far. A remaining month with no figure
// a year earlier takes this year's monthly average instead.
export function projectYearEnd(figures: MonthFigure[], year: string) {
  const own = inYear(figures, year);

  if (own.length === 0) {
    return undefined;
  }

  const byMonth = toMap(figures);
  const total = sum(own);
  const lastMonth = own[own.length - 1].month;
  const remaining = monthsOfYear(year).filter((month) => month > lastMonth);
  const comparison = yearOverYear(figures, year);
  // One or two months can swing a ratio a long way, so it is kept within a
  // plausible band.
  const ratio =
    comparison && comparison.previous > 0
      ? Math.min(1.25, Math.max(0.75, comparison.current / comparison.previous))
      : undefined;
  const average = total / own.length;
  let usedLastYear = 0;
  const rest = remaining.reduce((running, month) => {
    const previous = byMonth.get(sameMonthLastYear(month));

    if (previous !== undefined && ratio !== undefined) {
      usedLastYear += 1;

      return running + previous * ratio;
    }

    return running + average;
  }, 0);

  return {
    projected: total + rest,
    total,
    remainingMonths: remaining.length,
    basis:
      remaining.length === 0
        ? ("final" as const)
        : usedLastYear === remaining.length
          ? ("last year" as const)
          : ("average" as const),
  };
}

export type MonthTarget = {
  id: "last-year" | "best-for-month" | "average" | "goal" | "best-ever";
  label: string;
  amount: number;
};

// The figures worth beating in one month, smallest first. `figures` may
// include the month itself; it is ignored.
export function monthTargets(
  figures: MonthFigure[],
  month: string,
  goalForMonth?: number,
): MonthTarget[] {
  const earlier = figures.filter((figure) => figure.month < month);
  const byMonth = toMap(earlier);
  const targets: MonthTarget[] = [];
  const lastYearMonth = sameMonthLastYear(month);
  const lastYear = byMonth.get(lastYearMonth);

  if (lastYear !== undefined) {
    targets.push({
      id: "last-year",
      label: monthYearLabel(lastYearMonth),
      amount: lastYear,
    });
  }

  const bestSameMonth = bestForCalendarMonth(earlier, month);

  if (bestSameMonth && bestSameMonth.month !== lastYearMonth) {
    targets.push({
      id: "best-for-month",
      label: `Best ${monthName(month)} on record (${bestSameMonth.month.slice(0, 4)})`,
      amount: bestSameMonth.amount,
    });
  }

  const lastTwelve = sorted(earlier).slice(-12);

  if (lastTwelve.length >= 3) {
    targets.push({
      id: "average",
      label:
        lastTwelve.length === 12
          ? "Average month, last 12 months"
          : `Average month, last ${lastTwelve.length} months`,
      amount: sum(lastTwelve) / lastTwelve.length,
    });
  }

  if (goalForMonth !== undefined && goalForMonth > 0) {
    targets.push({
      id: "goal",
      label: `${monthName(month)}'s share of my goal`,
      amount: goalForMonth,
    });
  }

  const record = best(earlier);

  if (record) {
    targets.push({
      id: "best-ever",
      label: `Best month on record (${monthYearLabel(record.month)})`,
      amount: record.amount,
    });
  }

  return targets.sort((a, b) => a.amount - b.amount);
}

// What stands out about one finished month.
export function recapMonth(figures: MonthFigure[], month: string) {
  const byMonth = toMap(figures);
  const amount = byMonth.get(month);

  if (amount === undefined) {
    return undefined;
  }

  const earlier = figures.filter((figure) => figure.month < month);
  const previous = byMonth.get(sameMonthLastYear(month));
  const record = best(earlier);
  const bestSameMonth = bestForCalendarMonth(earlier, month);
  const year = month.slice(0, 4);
  const yearSoFar = inYear(figures, year).filter((figure) => figure.month <= month);

  return {
    month,
    amount,
    previous,
    change: previous === undefined ? undefined : amount - previous,
    changePct:
      previous === undefined || previous <= 0
        ? undefined
        : ((amount - previous) / previous) * 100,
    // A record needs something to have beaten.
    bestEver: record !== undefined && amount > record.amount,
    bestForCalendarMonth: bestSameMonth !== undefined && amount > bestSameMonth.amount,
    rankInYear: {
      rank: yearSoFar.filter((figure) => figure.amount > amount).length + 1,
      of: yearSoFar.length,
    },
    streak: streaks(figures, year, month).current,
  };
}

export type Badge = {
  id: string;
  title: string;
  earned: boolean;
  detail: string;
};

function plural(count: number, word: string) {
  return `${count} ${word}${count === 1 ? "" : "s"}`;
}

// The marks a doctor can earn in a year. Each one is measured against their
// own history, never against another doctor.
export function badgesForYear(
  figures: MonthFigure[],
  year: string,
  goal?: { pct: number; variance: number },
): Badge[] {
  const own = inYear(figures, year);
  const previousYear = String(Number(year) - 1);
  const previous = inYear(figures, previousYear);
  const before = figures.filter((figure) => figure.month < `${year}-01`);
  const total = sum(own);
  const badges: Badge[] = [];
  const results = monthResults(figures, year);

  if (results.length > 0 || previous.length > 0) {
    const wins = results.filter((result) => result.won).length;
    const run = streaks(figures, year, own.at(-1)?.month);

    badges.push({
      id: "streak",
      title: "Three in a row",
      earned: run.longestInYear >= 3,
      detail:
        run.longestInYear >= 3
          ? `${plural(run.longestInYear, "month")} running ahead of the same month in ${previousYear}.`
          : run.current > 0
            ? `${plural(run.current, "month")} running so far. Beat the same month of ${previousYear} three times in a row.`
            : `Beat the same month of ${previousYear} three times in a row.`,
    });
    badges.push({
      id: "winning-record",
      title: "Winning record",
      earned: results.length > 0 && wins > results.length - wins,
      detail:
        results.length > 0
          ? `Ahead of ${previousYear} in ${wins} of ${plural(results.length, "month")}.`
          : `Finish ahead of ${previousYear} in more months than not.`,
    });
  }

  const record = best(before);

  if (record) {
    const beaten = best(own.filter((figure) => figure.amount > record.amount));

    badges.push({
      id: "record-month",
      title: "Record month",
      earned: beaten !== undefined,
      detail: beaten
        ? `${monthName(beaten.month)}: ${money(beaten.amount)}, the best month on record.`
        : `The month to beat is ${money(record.amount)} (${monthYearLabel(record.month)}).`,
    });
  }

  const marks = milestones(figures, year, 1_000_000);
  const million = marks.reached[0];

  if (million) {
    const earlier =
      million.previousYearMonth === undefined
        ? undefined
        : Number(million.previousYearMonth.slice(5)) - Number(million.month.slice(5));

    badges.push({
      id: "million",
      title: "Million mark",
      earned: true,
      detail: `Reached in ${monthName(million.month)}${
        earlier === undefined
          ? "."
          : earlier === 0
            ? `, the same month as in ${previousYear}.`
            : earlier > 0
              ? `, ${plural(earlier, "month")} earlier than in ${previousYear}.`
              : `, ${plural(-earlier, "month")} later than in ${previousYear}.`
      }`,
    });
  } else {
    badges.push({
      id: "million",
      title: "Million mark",
      earned: false,
      detail: `${money(1_000_000 - total)} to go.`,
    });
  }

  // Only a full prior year is worth passing.
  if (previous.length === 12) {
    const previousTotal = sum(previous);
    const gap = previousTotal - total;
    const lastMonth = own.at(-1)?.month;
    const monthsLeft = lastMonth ? 12 - Number(lastMonth.slice(5)) : 12;

    badges.push({
      id: "past-last-year",
      title: `Past ${previousYear}`,
      earned: own.length > 0 && gap <= 0,
      detail:
        own.length > 0 && gap <= 0
          ? `${money(total)} against ${money(previousTotal)} for all of ${previousYear}.`
          : monthsLeft === 1
            ? `${money(gap)} in the last month passes ${previousYear}'s ${money(previousTotal)}.`
            : monthsLeft > 0
              ? `${money(gap)} to go to pass ${previousYear}'s ${money(previousTotal)}: ${money(gap / monthsLeft)} a month over the ${monthsLeft} months left.`
            : `Finished ${money(gap)} short of ${previousYear}'s ${money(previousTotal)}.`,
    });
  }

  if (goal) {
    badges.push({
      id: "goal-pace",
      title: "On goal pace",
      earned: goal.variance >= 0,
      detail:
        goal.variance >= 0
          ? `${money(goal.variance)} ahead of my goal to date.`
          : `${money(-goal.variance)} behind my goal to date.`,
    });
  }

  return badges;
}
