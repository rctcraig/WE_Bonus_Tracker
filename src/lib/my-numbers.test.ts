import { describe, expect, it } from "vitest";
import {
  buildMyMonths,
  entryDatesForMonth,
  finishedFigures,
  goalForMonth,
  summarizeMyYear,
  type MyMonthInput,
} from "@/lib/my-numbers";

function month(
  id: string,
  label: string,
  overrides: Partial<MyMonthInput> = {},
): MyMonthInput {
  return {
    month: id,
    label,
    groupProduction: 800_000,
    groupDoctorDays: 80,
    staffGoal: 750_000,
    masterGoal: 800_000,
    myDays: 16,
    ...overrides,
  };
}

const months = [
  month("2027-01", "January"),
  month("2027-02", "February", { staffGoal: 250_000, masterGoal: 200_000 }),
  month("2027-03", "March", { myDays: 0 }),
];

describe("buildMyMonths", () => {
  it("sums daily figures and compares them with the group", () => {
    const [january, february] = buildMyMonths(
      months,
      [
        { date: "2027-01-04", amount: 10_000 },
        { date: "2027-01-05", amount: 12_000 },
      ],
      [],
    );

    expect(january.myProduction).toBe(22_000);
    expect(january.source).toBe("daily");
    expect(january.dailyDaysEntered).toBe(2);
    expect(january.myPerDay).toBe(22_000 / 16);
    expect(january.groupPerDoctorDay).toBe(10_000);
    expect(january.shareOfGroup).toBeCloseTo(2.75, 10);
    // Nothing entered for February: blank, not zero.
    expect(february.myProduction).toBeUndefined();
    expect(february.source).toBeUndefined();
    expect(february.myPerDay).toBeUndefined();
  });

  it("lets a month total override the daily sum", () => {
    const [january] = buildMyMonths(
      months,
      [{ date: "2027-01-04", amount: 10_000 }],
      [{ month: "2027-01", amount: 176_000 }],
    );

    expect(january.myProduction).toBe(176_000);
    expect(january.source).toBe("month total");
    expect(january.myPerDay).toBe(11_000);
  });

  it("gives production but no per-day figure when no days are confirmed", () => {
    const march = buildMyMonths(months, [], [
      { month: "2027-03", amount: 150_000 },
    ])[2];

    expect(march.myProduction).toBe(150_000);
    expect(march.myPerDay).toBeUndefined();
  });

  it("treats an entered zero as a figure", () => {
    const [january] = buildMyMonths(months, [], [
      { month: "2027-01", amount: 0 },
    ]);

    expect(january.myProduction).toBe(0);
    expect(january.source).toBe("month total");
  });
});

describe("summarizeMyYear", () => {
  const rows = buildMyMonths(
    months,
    [],
    [
      { month: "2027-01", amount: 176_000 },
      { month: "2027-03", amount: 150_000 },
    ],
  );

  it("totals production and compares per-day like for like", () => {
    const year = summarizeMyYear(rows, undefined);

    expect(year.monthsEntered).toBe(2);
    expect(year.throughLabel).toBe("March");
    expect(year.production).toBe(326_000);
    // March has no confirmed days, so only January feeds the per-day figure.
    expect(year.myDays).toBe(16);
    expect(year.myPerDay).toBe(11_000);
    expect(year.groupPerDoctorDay).toBe(10_000);
    // Share uses the group's production in the two months entered.
    expect(year.shareOfGroup).toBeCloseTo((326_000 / 1_600_000) * 100, 10);
    expect(year.staffGoal).toBeUndefined();
    expect(year.masterGoal).toBeUndefined();
  });

  it("spreads a personal goal along the practice's monthly goals", () => {
    const year = summarizeMyYear(rows, {
      staffGoal: 1_750_000,
      masterGoal: 1_800_000,
    });

    // Practice staff goals are 750 + 250 + 750 = 1,750K; all three months are
    // to date (the skipped February still counts), so the whole goal is due.
    expect(year.staffGoal?.goalToDate).toBeCloseTo(1_750_000, 6);
    expect(year.staffGoal?.variance).toBeCloseTo(326_000 - 1_750_000, 6);
    expect(year.staffGoal?.pctOfYear).toBeCloseTo((326_000 / 1_750_000) * 100, 10);
    // The master basis follows the master goals' own shape (800 + 200 + 800).
    expect(year.masterGoal?.goalToDate).toBeCloseTo(1_800_000, 6);
  });

  it("measures the goal only through the latest month entered", () => {
    const januaryOnly = buildMyMonths(months, [], [
      { month: "2027-01", amount: 176_000 },
    ]);
    const year = summarizeMyYear(januaryOnly, { staffGoal: 1_750_000 });

    // January is 750 of 1,750 of the practice's year.
    expect(year.staffGoal?.goalToDate).toBeCloseTo(750_000, 6);
    expect(year.staffGoal?.pct).toBeCloseTo((176_000 / 750_000) * 100, 10);
    expect(year.masterGoal).toBeUndefined();
  });

  it("uses the staff goal's shape for the master basis when master goals are incomplete", () => {
    const partial = buildMyMonths(
      [months[0], { ...months[1], masterGoal: undefined }, months[2]],
      [],
      [{ month: "2027-01", amount: 176_000 }],
    );
    const year = summarizeMyYear(partial, { masterGoal: 1_750_000 });

    expect(year.masterGoal?.goalToDate).toBeCloseTo(750_000, 6);
  });

  it("is empty before anything is entered", () => {
    const year = summarizeMyYear(buildMyMonths(months, [], []), {
      staffGoal: 1_000_000,
    });

    expect(year.monthsEntered).toBe(0);
    expect(year.production).toBe(0);
    expect(year.myPerDay).toBeUndefined();
    expect(year.shareOfGroup).toBeUndefined();
    expect(year.staffGoal?.goalToDate).toBe(0);
  });
});

describe("official figures and months in progress", () => {
  it("uses S1P's final figure ahead of anything the doctor entered", () => {
    const [january] = buildMyMonths(
      months,
      [{ date: "2027-01-04", amount: 10_000 }],
      [{ month: "2027-01", amount: 176_000 }],
      [{ month: "2027-01", amount: 181_450 }],
      "2027-01",
    );

    expect(january.myProduction).toBe(181_450);
    expect(january.source).toBe("official");
    expect(january.inProgress).toBe(false);
    // The daily figures are still counted as entered.
    expect(january.dailyDaysEntered).toBe(1);
  });

  it("treats the current month on daily figures as still running", () => {
    const rows = buildMyMonths(
      months,
      [
        { date: "2027-01-04", amount: 10_000 },
        { date: "2027-02-01", amount: 9_000 },
      ],
      [],
      [],
      "2027-02",
    );

    // January is over, so its daily figures stand as the month.
    expect(rows[0].inProgress).toBe(false);
    expect(rows[1].inProgress).toBe(true);

    const year = summarizeMyYear(rows, { staffGoal: 1_750_000 });

    // February is reported beside the year, not inside it, and the goal is
    // measured through January only.
    expect(year.production).toBe(10_000);
    expect(year.monthsEntered).toBe(1);
    expect(year.throughLabel).toBe("January");
    expect(year.throughMonth).toBe("2027-01");
    expect(year.inProgress).toEqual({ label: "February", production: 9_000 });
    expect(year.staffGoal?.goalToDate).toBeCloseTo(750_000, 6);
  });

  it("counts a month total for the current month as a finished month", () => {
    const rows = buildMyMonths(
      months,
      [],
      [{ month: "2027-02", amount: 150_000 }],
      [],
      "2027-02",
    );

    expect(rows[1].inProgress).toBe(false);
    expect(summarizeMyYear(rows, undefined).inProgress).toBeUndefined();
  });

  it("spreads a goal evenly over a year the practice has no goals for", () => {
    const bare = months.map((row) => ({ ...row, staffGoal: 0, masterGoal: undefined }));
    const rows = buildMyMonths(bare, [], [], [{ month: "2027-01", amount: 100_000 }]);
    const year = summarizeMyYear(rows, { staffGoal: 900_000, masterGoal: 600_000 });

    // Three months in this fixture, so one month is a third of the goal.
    expect(year.staffGoal?.goalToDate).toBeCloseTo(300_000, 6);
    expect(year.masterGoal?.goalToDate).toBeCloseTo(200_000, 6);
    expect(goalForMonth(rows, "2027-02", 900_000)).toBeCloseTo(300_000, 6);
  });
});

describe("goalForMonth", () => {
  const rows = buildMyMonths(months, [], []);

  it("gives a month its share of the goal on the practice's shape", () => {
    // Practice staff goals are 750 + 250 + 750.
    expect(goalForMonth(rows, "2027-02", 1_750_000)).toBeCloseTo(250_000, 6);
    expect(goalForMonth(rows, "2027-01", 1_750_000)).toBeCloseTo(750_000, 6);
  });

  it("is undefined without a goal or for a month outside the year", () => {
    expect(goalForMonth(rows, "2027-02", undefined)).toBeUndefined();
    expect(goalForMonth(rows, "2028-02", 1_000_000)).toBeUndefined();
  });
});

describe("finishedFigures", () => {
  it("takes the official figure, then the month total, then finished daily sums", () => {
    const figures = finishedFigures(
      [{ month: "2026-11", amount: 150_000 }],
      [
        { month: "2026-11", amount: 149_000 },
        { month: "2026-12", amount: 140_000 },
      ],
      [
        { date: "2026-10-05", amount: 9_000 },
        { date: "2026-10-06", amount: 8_000 },
        { date: "2026-12-01", amount: 7_000 },
        // The current month's daily figures are a running total, not a month.
        { date: "2027-01-04", amount: 6_000 },
      ],
      "2027-01",
    );

    expect(figures).toEqual([
      { month: "2026-10", amount: 17_000 },
      { month: "2026-11", amount: 150_000 },
      { month: "2026-12", amount: 140_000 },
    ]);
  });
});

describe("entryDatesForMonth", () => {
  it("lists the weekdays of the month", () => {
    const dates = entryDatesForMonth("2027-01", []);

    // January 2027: Fri 1st, then four full weeks, no weekend days.
    expect(dates).toHaveLength(21);
    expect(dates[0]).toBe("2027-01-01");
    expect(dates.at(-1)).toBe("2027-01-29");
    expect(dates).not.toContain("2027-01-02");
  });

  it("adds worked or entered weekend dates from the same month only", () => {
    const dates = entryDatesForMonth("2027-01", [
      "2027-01-09",
      "2027-02-06",
      "2027-01-04",
    ]);

    expect(dates).toContain("2027-01-09");
    expect(dates).not.toContain("2027-02-06");
    expect(dates).toHaveLength(22);
    expect(dates.indexOf("2027-01-09")).toBe(dates.indexOf("2027-01-08") + 1);
  });
});
