// Static renders of the history sections of My numbers: what a doctor reads
// on first paint. No browser, so hover and keyboard are not covered here.
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  MonthBarsChart,
  YearGapChart,
} from "@/app/my-numbers/history-charts";
import {
  MonthInPlay,
  MonthRecap,
  YearByYear,
  YearMarks,
} from "@/app/my-numbers/insights";
import {
  amountsByMonth,
  badgesForYear,
  cumulativeByMonth,
  milestones,
  monthTargets,
  recapMonth,
  trailingTwelve,
  yearTotals,
  type MonthFigure,
} from "@/lib/my-history";

function year(name: string, amounts: number[]): MonthFigure[] {
  return amounts.map((amount, index) => ({
    month: `${name}-${String(index + 1).padStart(2, "0")}`,
    amount: amount * 1000,
  }));
}

// Invented figures: a full 2025 and ten months of 2026.
const figures = [
  ...year("2025", [150, 130, 110, 155, 150, 175, 180, 165, 165, 150, 130, 135]),
  ...year("2026", [165, 140, 100, 140, 145, 160, 160, 155, 150, 185]),
];

function text(html: string) {
  return html
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ");
}

describe("MonthRecap", () => {
  it("leads with the latest month and what stands out about it", () => {
    const recap = recapMonth(figures, "2026-10");
    const shown = text(
      renderToStaticMarkup(
        <MonthRecap
          recap={recap!}
          trailing={trailingTwelve(figures, "2026-10")}
        />,
      ),
    );

    expect(shown).toContain("Latest month · October 2026 · S1P final");
    expect(shown).toContain("$185,000");
    expect(shown).toContain("Best month on record");
    expect(shown).toContain("+$35,000 (+23.3%) on October 2025");
    expect(shown).toContain("Best month of 2026 so far");
    expect(shown).toContain("Last 12 months $1,765,000");
    // One month ahead of last year is not a run worth announcing.
    expect(shown).not.toContain("running ahead of last year");
  });

  it("shows a down month as down, without calling it a record", () => {
    const shown = text(
      renderToStaticMarkup(
        <MonthRecap
          recap={recapMonth(figures, "2026-09")!}
          trailing={undefined}
        />,
      ),
    );

    expect(shown).toContain("September 2026 · S1P final");
    expect(shown).toContain("-$15,000 (-9.1%) on September 2025");
    expect(shown).toContain("5th best of 9 months in 2026");
    expect(shown).not.toContain("on record");
  });
});

describe("MonthInPlay", () => {
  const targets = monthTargets(figures, "2026-11", 160_000);

  it("shows the ladder of targets and how far along the month is", () => {
    const shown = text(
      renderToStaticMarkup(
        <MonthInPlay
          month="2026-11"
          soFar={140_000}
          daysEntered={14}
          targets={targets}
          sameMonthHistory={[{ month: "2025-11", amount: 130_000 }]}
          scheduledDaysLeft={4}
          waitingOn={["2026-10"]}
        />,
      ),
    );

    expect(shown).toContain("November: the month in play");
    expect(shown).toContain(
      "$140,000 so far, from 14 days entered · 1 of 4 targets cleared",
    );
    expect(shown).toContain("November 2025 $130,000");
    expect(shown).toContain("Cleared");
    expect(shown).toContain("Average month, last 12 months $147,083");
    expect(shown).toContain("$7,083 to go");
    expect(shown).toContain("November's share of my goal $160,000");
    expect(shown).toContain("Best month on record (October 2026) $185,000");
    // The next target, spread over the days still on the schedule.
    expect(shown).toContain(
      "4 scheduled days left: $1,771 a day reaches Average month, last 12 months.",
    );
    expect(shown).toContain("November in earlier years: 2025 $130,000");
    expect(shown).toContain("No final figure yet for October.");
  });

  it("invites daily figures before anything is entered", () => {
    const shown = text(
      renderToStaticMarkup(
        <MonthInPlay
          month="2026-11"
          targets={targets}
          sameMonthHistory={[]}
          waitingOn={[]}
        />,
      ),
    );

    expect(shown).toContain("No figures yet");
    expect(shown).toContain(
      "Optional: enter your daily figures below to see what it takes to finish the month on target.",
    );
    expect(shown).toContain("To beat");
    expect(shown).not.toContain("to go");
    expect(shown).not.toContain("scheduled day");
  });

  it("says so when there is no history to set targets from", () => {
    const shown = text(
      renderToStaticMarkup(
        <MonthInPlay
          month="2026-11"
          targets={[]}
          sameMonthHistory={[]}
          waitingOn={[]}
        />,
      ),
    );

    expect(shown).toContain(
      "Targets appear here once there are earlier months to measure against.",
    );
  });
});

describe("YearMarks", () => {
  it("lists each mark as earned or not, with the round numbers passed", () => {
    const marks = milestones(figures, "2026");
    const html = renderToStaticMarkup(
      <YearMarks
        year="2026"
        badges={badgesForYear(figures, "2026")}
        reached={marks.reached}
        next={marks.next}
      />,
    );
    const shown = text(html);

    expect(shown).toContain("Marks for 2026");
    expect(shown).toContain("2 of 5 earned");
    expect(shown).toContain("Record month (earned)");
    expect(shown).toContain("October: $185,000, the best month on record.");
    expect(shown).toContain("Winning record (not yet earned)");
    expect(shown).toContain("Ahead of 2025 in 3 of 10 months.");
    expect(shown).toContain("Million mark (earned)");
    expect(shown).toContain(
      "Passed this year: $500,000 in April · $1,000,000 in July · $1,500,000 in October.",
    );
    expect(shown).toContain("Next mark: $2,000,000, $500,000 away.");
  });
});

describe("YearByYear", () => {
  it("sets each year against the one before over the shared months", () => {
    const shown = text(
      renderToStaticMarkup(<YearByYear totals={yearTotals(figures)} />),
    );

    // Newest first.
    expect(shown.indexOf("2026")).toBeLessThan(shown.indexOf("2025 $1,795,000"));
    expect(shown).toContain("2026 $1,500,000 10 $150,000 $185,000 October");
    expect(shown).toContain("-$30,000 (-2.0%) over the same 10 months");
    expect(shown).toContain("2025 $1,795,000 12 $149,583 $180,000 July -");
  });
});

describe("a month on the doctor's own figures", () => {
  it("is drawn lighter and named as not final in the legend", () => {
    const current = amountsByMonth(figures, "2026");

    // November has only what the doctor entered.
    current[10] = 120_000;

    const html = renderToStaticMarkup(
      <MonthBarsChart
        year="2026"
        previousYear="2025"
        current={current}
        previous={amountsByMonth(figures, "2025")}
        notFinal={[10]}
      />,
    );

    expect(text(html)).toContain("2026 (lighter: my own figure, not final)");
    expect(html.match(/fill="#0f766e" opacity="0.45"/g)).toHaveLength(1);
    expect(html.match(/fill="#0f766e" opacity="1"/g)).toHaveLength(10);
  });
});

describe("charts", () => {
  it("draws the gap to last year with a legend and the latest gap labeled", () => {
    const html = renderToStaticMarkup(
      <YearGapChart
        year="2026"
        previousYear="2025"
        current={cumulativeByMonth(figures, "2026")}
        previous={cumulativeByMonth(figures, "2025")}
        goalPace={Array.from({ length: 12 }, (_, i) => (i + 1) * 150_000)}
      />,
    );
    const shown = text(html);

    expect(shown).toContain("2026 against 2025");
    expect(shown).toContain("2026 against my goal pace");
    // Through October: 1,500K against 1,530K.
    expect(shown).toContain("-$30,000");
    expect(html).toContain(
      'aria-label="Running total for 2026, ahead of or behind the same point in 2025.',
    );
    expect(html).toContain('tabindex="0"');
  });

  it("explains an empty gap chart instead of drawing one", () => {
    const shown = text(
      renderToStaticMarkup(
        <YearGapChart
          year="2025"
          previousYear="2024"
          current={cumulativeByMonth(figures, "2025")}
          previous={cumulativeByMonth(figures, "2024")}
        />,
      ),
    );

    expect(shown).toContain("Nothing to compare yet.");
  });

  it("draws a bar per month with last year marked and the average named", () => {
    const html = renderToStaticMarkup(
      <MonthBarsChart
        year="2026"
        previousYear="2025"
        current={amountsByMonth(figures, "2026")}
        previous={amountsByMonth(figures, "2025")}
        reference={{ label: "2025 average month", amount: 149_583 }}
      />,
    );
    const shown = text(html);

    expect(shown).toContain("Same month in 2025");
    expect(shown).toContain("2025 average month: $149,583");
    // Ten bars for the ten months of 2026 with a figure.
    expect(html.match(/<path d="M[^"]*Z" fill="#0f766e"/g)).toHaveLength(10);
    expect(shown).not.toContain("not final");
    expect(shown).toContain("$200K");
  });
});
