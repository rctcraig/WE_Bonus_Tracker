import { describe, expect, it } from "vitest";
import {
  amountsByMonth,
  badgesForYear,
  bestForCalendarMonth,
  bestMonth,
  cumulativeByMonth,
  milestones,
  monthResults,
  monthTargets,
  projectYearEnd,
  recapMonth,
  shiftMonth,
  streaks,
  trailingTwelve,
  yearOverYear,
  yearTotals,
  type MonthFigure,
} from "@/lib/my-history";

function year(name: string, amounts: (number | undefined)[]): MonthFigure[] {
  return amounts.flatMap((amount, index) =>
    amount === undefined
      ? []
      : [{ month: `${name}-${String(index + 1).padStart(2, "0")}`, amount }],
  );
}

// A doctor who joined in August 2024, had a full 2025 and is ten months into
// 2026. Figures are in thousands to keep the sums easy to follow.
const k = (values: (number | undefined)[]) =>
  values.map((value) => (value === undefined ? undefined : value * 1000));
const figures = [
  ...year("2024", k([undefined, undefined, undefined, undefined, undefined, undefined, undefined, 70, 90, 100, 110, 95])),
  ...year("2025", k([115, 95, 135, 140, 105, 110, 100, 100, 110, 130, 115, 90])),
  ...year("2026", k([140, 120, 130, 150, 135, 155, 120, 115, 130, 155])),
];

describe("shiftMonth", () => {
  it("steps across year ends in both directions", () => {
    expect(shiftMonth("2026-01", -1)).toBe("2025-12");
    expect(shiftMonth("2025-12", 1)).toBe("2026-01");
    expect(shiftMonth("2026-03", -12)).toBe("2025-03");
  });
});

describe("yearOverYear", () => {
  it("compares only the months both years have a figure for", () => {
    const result = yearOverYear(figures, "2026");

    // Ten months of 2026 against the same ten of 2025, not all twelve.
    expect(result?.months).toBe(10);
    expect(result?.through).toBe("2026-10");
    expect(result?.current).toBe(1_350_000);
    expect(result?.previous).toBe(1_140_000);
    expect(result?.change).toBe(210_000);
    expect(result?.changePct).toBeCloseTo(18.42, 2);
  });

  it("sets a full year against a part year over the shared months only", () => {
    const result = yearOverYear(figures, "2025");

    expect(result?.months).toBe(5);
    expect(result?.current).toBe(545_000);
    expect(result?.previous).toBe(465_000);
  });

  it("is undefined when the year before has nothing to compare", () => {
    expect(yearOverYear(figures, "2024")).toBeUndefined();
    expect(yearOverYear(figures, "2027")).toBeUndefined();
  });
});

describe("yearTotals", () => {
  it("gives each year's total, average month and best month", () => {
    const totals = yearTotals(figures);

    expect(totals.map((row) => row.year)).toEqual(["2024", "2025", "2026"]);
    expect(totals[0]).toMatchObject({ total: 465_000, months: 5, average: 93_000 });
    expect(totals[1].best).toEqual({ month: "2025-04", amount: 140_000 });
    expect(totals[2].againstPriorYear?.months).toBe(10);
    expect(totals[0].againstPriorYear).toBeUndefined();
  });
});

describe("records", () => {
  it("finds the best month and the best of one calendar month", () => {
    // April and October 2026 tie at 155,000; the earlier one holds the record.
    expect(bestMonth(figures)).toEqual({ month: "2026-06", amount: 155_000 });
    expect(bestForCalendarMonth(figures, "2027-08")).toEqual({
      month: "2026-08",
      amount: 115_000,
    });
    expect(bestForCalendarMonth(figures, "2027-12")).toEqual({
      month: "2024-12",
      amount: 95_000,
    });
  });
});

describe("monthResults and streaks", () => {
  it("marks each month ahead of or behind the same month a year earlier", () => {
    const results = monthResults(figures, "2026");

    expect(results).toHaveLength(10);
    expect(results[2]).toMatchObject({
      month: "2026-03",
      previous: 135_000,
      change: -5_000,
      won: false,
    });
    expect(results.filter((result) => result.won)).toHaveLength(9);
  });

  it("counts the current run and the longest run in the year", () => {
    // 2026: Jan W, Feb W, Mar L, then Apr-Oct all W.
    expect(streaks(figures, "2026")).toEqual({ current: 7, longestInYear: 7 });
    expect(streaks(figures, "2026", "2026-02")).toEqual({
      current: 2,
      longestInYear: 2,
    });
    expect(streaks(figures, "2026", "2026-03").current).toBe(0);
  });

  it("carries a run across the turn of the year", () => {
    const run = [
      ...year("2024", k([10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10])),
      ...year("2025", k([10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 11, 11])),
      ...year("2026", k([12, 12])),
    ];

    expect(streaks(run, "2026")).toEqual({ current: 4, longestInYear: 2 });
  });

  it("does not let a month with nothing to compare break a run", () => {
    // 2025 Jan-Jul have no 2024 figure; Aug-Dec 2025 compare with 2024.
    expect(streaks(figures, "2025")).toEqual({ current: 0, longestInYear: 4 });
  });
});

describe("cumulativeByMonth and amountsByMonth", () => {
  it("runs the total from the first figure to the last and stops there", () => {
    const running = cumulativeByMonth(figures, "2024");

    expect(running.slice(0, 7)).toEqual(Array(7).fill(undefined));
    expect(running.slice(7)).toEqual([70_000, 160_000, 260_000, 370_000, 465_000]);
    expect(cumulativeByMonth(figures, "2026")[9]).toBe(1_350_000);
    expect(cumulativeByMonth(figures, "2026")[10]).toBeUndefined();
    expect(cumulativeByMonth(figures, "2030")).toEqual(Array(12).fill(undefined));
  });

  it("lays a year out by calendar month", () => {
    expect(amountsByMonth(figures, "2024")[7]).toBe(70_000);
    expect(amountsByMonth(figures, "2024")[0]).toBeUndefined();
  });
});

describe("milestones", () => {
  it("names the month each mark was reached, this year and last", () => {
    const marks = milestones(figures, "2026");

    expect(marks.total).toBe(1_350_000);
    expect(marks.reached).toEqual([
      // 2026 reaches 500K in April (540K); 2025 reached it in May (590K).
      { amount: 500_000, month: "2026-04", previousYearMonth: "2025-05" },
      // 2026 reaches 1M in August (1,065K); 2025 in September (1,010K).
      { amount: 1_000_000, month: "2026-08", previousYearMonth: "2025-09" },
    ]);
    expect(marks.next).toEqual({ amount: 1_500_000, remaining: 150_000 });
  });

  it("leaves last year's month blank when it never got there", () => {
    expect(milestones(figures, "2025").reached[0].previousYearMonth).toBeUndefined();
  });
});

describe("trailingTwelve", () => {
  it("totals the last twelve months and the twelve before them", () => {
    const result = trailingTwelve(figures, "2026-10");

    // Nov 2025 - Oct 2026 = 115 + 90 + 1,350.
    expect(result?.total).toBe(1_555_000);
    expect(result?.average).toBeCloseTo(129_583.33, 2);
    // Nov 2024 - Oct 2025 = 110 + 95 + 1,140.
    expect(result?.previousTotal).toBe(1_345_000);
    expect(result?.change).toBe(210_000);
  });

  it("is undefined without twelve figures, and has no change without 24", () => {
    expect(trailingTwelve(figures, "2025-06")).toBeUndefined();
    expect(trailingTwelve(figures, "2025-08")?.previousTotal).toBeUndefined();
  });
});

describe("projectYearEnd", () => {
  it("scales the months left by this year's run against last year", () => {
    const result = projectYearEnd(figures, "2026");
    const ratio = 1_350_000 / 1_140_000;

    expect(result?.remainingMonths).toBe(2);
    expect(result?.basis).toBe("last year");
    expect(result?.projected).toBeCloseTo(1_350_000 + (115_000 + 90_000) * ratio, 4);
  });

  it("keeps the scaling within a plausible band", () => {
    const hot = [
      ...year("2025", k(Array(12).fill(10))),
      ...year("2026", k([30])),
    ];

    // 3x last January is capped at 1.25x for the eleven months left.
    expect(projectYearEnd(hot, "2026")?.projected).toBeCloseTo(
      30_000 + 11 * 10_000 * 1.25,
      4,
    );
  });

  it("falls back to the year's average month, and is final at twelve", () => {
    const fresh = year("2026", k([100, 120]));

    expect(projectYearEnd(fresh, "2026")).toMatchObject({
      projected: 220_000 + 10 * 110_000,
      basis: "average",
    });
    expect(projectYearEnd(figures, "2025")).toMatchObject({
      projected: 1_345_000,
      basis: "final",
      remainingMonths: 0,
    });
    expect(projectYearEnd(figures, "2027")).toBeUndefined();
  });
});

describe("monthTargets", () => {
  it("lists what is worth beating in a month, smallest first", () => {
    const targets = monthTargets(figures, "2026-11", 125_000);

    expect(targets.map((target) => [target.id, target.amount])).toEqual([
      ["last-year", 115_000],
      ["goal", 125_000],
      ["average", 1_555_000 / 12],
      ["best-ever", 155_000],
    ]);
    expect(targets[0].label).toBe("November 2025");
    expect(targets[3].label).toBe("Best month on record (June 2026)");
  });

  it("adds the best of that calendar month when it was not last year", () => {
    const targets = monthTargets(figures, "2026-12");
    const best = targets.find((target) => target.id === "best-for-month");

    expect(best).toMatchObject({
      label: "Best December on record (2024)",
      amount: 95_000,
    });
    expect(targets.some((target) => target.id === "goal")).toBe(false);
  });

  it("ignores the month itself and anything after it", () => {
    const withMonth = [...figures, { month: "2026-11", amount: 999_000 }];

    expect(monthTargets(withMonth, "2026-11")).toEqual(monthTargets(figures, "2026-11"));
  });

  it("has nothing to offer with no history", () => {
    expect(monthTargets([], "2026-01")).toEqual([]);
  });
});

describe("recapMonth", () => {
  it("says what stands out about a finished month", () => {
    const recap = recapMonth(figures, "2026-10");

    expect(recap).toMatchObject({
      amount: 155_000,
      previous: 130_000,
      change: 25_000,
      // It ties June's 155,000, and a record has to be beaten.
      bestEver: false,
      bestForCalendarMonth: true,
      rankInYear: { rank: 1, of: 10 },
      streak: 7,
    });
    expect(recap?.changePct).toBeCloseTo(19.23, 2);
  });

  it("flags a new best month, and ranks an ordinary one", () => {
    expect(recapMonth(figures, "2026-06")?.bestEver).toBe(true);
    expect(recapMonth(figures, "2026-03")).toMatchObject({
      bestEver: false,
      bestForCalendarMonth: false,
      rankInYear: { rank: 2, of: 3 },
      streak: 0,
    });
  });

  it("never calls the very first month a record", () => {
    expect(recapMonth(figures, "2024-08")).toMatchObject({
      bestEver: false,
      bestForCalendarMonth: false,
      previous: undefined,
      change: undefined,
    });
    expect(recapMonth(figures, "2027-01")).toBeUndefined();
  });
});

describe("badgesForYear", () => {
  const byId = (badges: ReturnType<typeof badgesForYear>) =>
    Object.fromEntries(badges.map((badge) => [badge.id, badge]));

  it("awards the marks a strong year has earned", () => {
    const badges = byId(
      badgesForYear(figures, "2026", { pct: 104, variance: 52_000 }),
    );

    expect(badges.streak).toMatchObject({ earned: true });
    expect(badges.streak.detail).toContain("7 months running");
    expect(badges["winning-record"]).toMatchObject({
      earned: true,
      detail: "Ahead of 2025 in 9 of 10 months.",
    });
    expect(badges["record-month"].earned).toBe(true);
    expect(badges["record-month"].detail).toBe(
      "June: $155,000, the best month on record.",
    );
    expect(badges.million).toMatchObject({
      earned: true,
      detail: "Reached in August, 1 month earlier than in 2025.",
    });
    // 1,350K of 2026 has already passed all of 2025's 1,345K.
    expect(badges["past-last-year"].earned).toBe(true);
    expect(badges["goal-pace"]).toMatchObject({
      earned: true,
      detail: "$52,000 ahead of my goal to date.",
    });
  });

  it("says what is left to do for the marks not yet earned", () => {
    const slow = [
      ...year("2025", k([100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100])),
      ...year("2026", k([90, 110, 90])),
    ];
    const badges = byId(
      badgesForYear(slow, "2026", { pct: 90, variance: -30_000 }),
    );

    expect(badges.streak.earned).toBe(false);
    expect(badges["winning-record"]).toMatchObject({
      earned: false,
      detail: "Ahead of 2025 in 1 of 3 months.",
    });
    expect(badges["record-month"]).toMatchObject({ earned: true });
    expect(badges.million).toMatchObject({
      earned: false,
      detail: "$710,000 to go.",
    });
    expect(badges["past-last-year"]).toMatchObject({ earned: false });
    expect(badges["past-last-year"].detail).toBe(
      "$910,000 to go to pass 2025's $1,200,000: $101,111 a month over the 9 months left.",
    );
    expect(badges["goal-pace"].detail).toBe("$30,000 behind my goal to date.");
  });

  it("leaves out marks that have nothing to be measured against", () => {
    const first = byId(badgesForYear(figures, "2024"));

    // No earlier year: nothing to streak against, no record to beat, and no
    // full prior year to pass.
    expect(Object.keys(first)).toEqual(["million"]);
    // 2024 was a part year, so 2025 is not asked to "pass" it.
    expect(byId(badgesForYear(figures, "2025"))["past-last-year"]).toBeUndefined();
    expect(byId(badgesForYear(figures, "2026"))["goal-pace"]).toBeUndefined();
  });
});
