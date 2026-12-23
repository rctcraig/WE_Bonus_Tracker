import { Award, Check, Crosshair, Trophy } from "lucide-react";
import { StatusBadge } from "@/components/status-badge";
import { money, percent } from "@/lib/format";
import {
  monthName,
  monthYearLabel,
  type Badge,
  type Milestone,
  type MonthFigure,
  type MonthTarget,
  type YearTotal,
  type recapMonth,
  type trailingTwelve,
} from "@/lib/my-history";

// The sections of My numbers that read a doctor's history back to them: the
// latest month's result, the month in play, the marks earned this year and the
// year-by-year record. Each takes figures already worked out by the page.

function signedMoney(value: number) {
  return `${value >= 0 ? "+" : "-"}${money(Math.abs(value))}`;
}

function signedPercent(value: number) {
  return `${value >= 0 ? "+" : "-"}${percent(Math.abs(value))}`;
}

function plural(count: number, word: string) {
  return `${count} ${word}${count === 1 ? "" : "s"}`;
}

function ordinal(value: number) {
  const tens = value % 100;
  const suffix =
    tens >= 11 && tens <= 13
      ? "th"
      : (["th", "st", "nd", "rd"][value % 10] ?? "th");

  return `${value}${suffix}`;
}

type Recap = NonNullable<ReturnType<typeof recapMonth>>;
type Trailing = ReturnType<typeof trailingTwelve>;

export function MonthRecap({
  recap,
  trailing,
}: {
  recap: Recap;
  trailing: Trailing;
}) {
  const year = recap.month.slice(0, 4);
  const lastYear = String(Number(year) - 1);

  return (
    <section className="rounded-lg border border-line bg-panel p-5 shadow-sm">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-xs font-medium uppercase tracking-[0.08em] text-muted">
            Latest month · {monthYearLabel(recap.month)} · S1P final
          </p>
          <p className="mt-2 text-4xl font-semibold text-ink">
            {money(recap.amount)}
          </p>
        </div>
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-background text-muted">
          <Trophy className="h-5 w-5" aria-hidden="true" />
        </div>
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        {recap.bestEver ? (
          <StatusBadge tone="good">Best month on record</StatusBadge>
        ) : recap.bestForCalendarMonth ? (
          <StatusBadge tone="good">
            Best {monthName(recap.month)} on record
          </StatusBadge>
        ) : null}
        {recap.change !== undefined ? (
          <StatusBadge tone={recap.change >= 0 ? "good" : "warning"}>
            {signedMoney(recap.change)}
            {recap.changePct !== undefined
              ? ` (${signedPercent(recap.changePct)})`
              : ""}{" "}
            on {monthName(recap.month)} {lastYear}
          </StatusBadge>
        ) : null}
        {recap.streak >= 2 ? (
          <StatusBadge tone="good">
            {plural(recap.streak, "month")} running ahead of last year
          </StatusBadge>
        ) : null}
        {recap.rankInYear.of >= 2 ? (
          <StatusBadge tone="neutral">
            {recap.rankInYear.rank === 1
              ? `Best month of ${year} so far`
              : `${ordinal(recap.rankInYear.rank)} best of ${plural(
                  recap.rankInYear.of,
                  "month",
                )} in ${year}`}
          </StatusBadge>
        ) : null}
        {trailing ? (
          <StatusBadge tone="neutral">
            Last 12 months {money(trailing.total)}
            {trailing.change !== undefined
              ? `, ${signedMoney(trailing.change)} on the 12 before`
              : ""}
          </StatusBadge>
        ) : null}
      </div>
    </section>
  );
}

export function MonthInPlay({
  month,
  soFar,
  daysEntered,
  targets,
  sameMonthHistory,
  scheduledDaysLeft,
  waitingOn,
}: {
  month: string;
  // What the doctor has entered for the month so far, if anything.
  soFar?: number;
  // How many days that covers, when it comes from daily figures. Entering
  // them is optional, so the figure may not cover every day worked.
  daysEntered?: number;
  targets: MonthTarget[];
  // The same calendar month in earlier years, oldest first.
  sameMonthHistory: MonthFigure[];
  // Days still on the doctor's schedule this month, when Setup plans by doctor.
  scheduledDaysLeft?: number;
  // Earlier months of the year with no figure yet.
  waitingOn: string[];
}) {
  const next = targets.find((target) => (soFar ?? 0) < target.amount);
  const cleared = targets.filter((target) => (soFar ?? 0) >= target.amount).length;
  const perDay =
    next && scheduledDaysLeft && scheduledDaysLeft > 0
      ? (next.amount - (soFar ?? 0)) / scheduledDaysLeft
      : undefined;

  return (
    <section className="rounded-lg border border-line bg-panel p-5 shadow-sm">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-ink">
            {monthName(month)}: the month in play
          </h2>
          <p className="mt-1 text-sm text-muted">
            The figures worth beating this month, all from your own history.
            Your daily figures track the month; S1P&apos;s final figure is
            the one that counts.
          </p>
        </div>
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-background text-muted">
          <Crosshair className="h-5 w-5" aria-hidden="true" />
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <p className="text-3xl font-semibold text-ink">
          {soFar === undefined ? "No figures yet" : money(soFar)}
        </p>
        <p className="text-sm text-muted">
          {soFar === undefined
            ? "Optional: enter your daily figures below to see what it takes to finish the month on target."
            : [
                daysEntered !== undefined
                  ? `so far, from ${plural(daysEntered, "day")} entered`
                  : "so far",
                targets.length > 0
                  ? `${cleared} of ${plural(targets.length, "target")} cleared`
                  : undefined,
              ]
                .filter(Boolean)
                .join(" · ")}
        </p>
      </div>

      {targets.length > 0 ? (
        <ul className="mt-4 space-y-2">
          {targets.map((target) => {
            const done = soFar !== undefined && soFar >= target.amount;
            const isNext = target === next && soFar !== undefined;
            const fill =
              soFar === undefined || target.amount <= 0
                ? 0
                : Math.min(100, (soFar / target.amount) * 100);

            return (
              <li
                key={target.id}
                className={`rounded-lg px-3 py-2 ${
                  done ? "bg-[#edf7f0]" : isNext ? "bg-[#fff6e8]" : "bg-background"
                }`}
              >
                <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 text-sm">
                  <span className="font-medium text-ink">{target.label}</span>
                  <span className="font-mono font-semibold text-ink">
                    {money(target.amount)}
                  </span>
                </div>
                <div className="mt-2 flex items-center gap-3">
                  <div className="h-2 flex-1 rounded-lg bg-[#e7e3d8]">
                    <div
                      className={`h-2 rounded-lg ${done ? "bg-success" : "bg-accent"}`}
                      style={{ width: `${fill}%` }}
                    />
                  </div>
                  <span
                    className={`w-28 shrink-0 text-right text-xs font-semibold ${
                      done ? "text-success" : "text-muted"
                    }`}
                  >
                    {done ? (
                      <span className="inline-flex items-center gap-1">
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                        Cleared
                      </span>
                    ) : soFar === undefined ? (
                      "To beat"
                    ) : (
                      `${money(target.amount - soFar)} to go`
                    )}
                  </span>
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="mt-4 rounded-lg bg-background px-3 py-2 text-sm text-muted">
          Targets appear here once there are earlier months to measure against.
        </p>
      )}

      <div className="mt-4 space-y-1 text-sm text-muted">
        {perDay !== undefined && next && scheduledDaysLeft ? (
          <p>
            {plural(scheduledDaysLeft, "scheduled day")} left: {money(perDay)} a
            day reaches {next.label}.
          </p>
        ) : null}
        {sameMonthHistory.length > 0 ? (
          <p>
            {monthName(month)} in earlier years:{" "}
            {sameMonthHistory
              .map((figure) => `${figure.month.slice(0, 4)} ${money(figure.amount)}`)
              .join(" · ")}
          </p>
        ) : null}
        {waitingOn.length > 0 ? (
          <p>
            No final figure yet for {waitingOn.map(monthName).join(", ")}.
          </p>
        ) : null}
      </div>
    </section>
  );
}

export function YearMarks({
  year,
  badges,
  reached,
  next,
}: {
  year: string;
  badges: Badge[];
  reached: Milestone[];
  next: { amount: number; remaining: number };
}) {
  const earned = badges.filter((badge) => badge.earned).length;

  return (
    <section className="rounded-lg border border-line bg-panel p-5 shadow-sm">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-ink">Marks for {year}</h2>
          <p className="mt-1 text-sm text-muted">
            {earned} of {badges.length} earned, each measured against your own
            record.
          </p>
        </div>
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-background text-muted">
          <Award className="h-5 w-5" aria-hidden="true" />
        </div>
      </div>
      <ul className="mt-4 grid gap-2 sm:grid-cols-2">
        {badges.map((badge) => (
          <li
            key={badge.id}
            className={`rounded-lg border px-3 py-2 ${
              badge.earned
                ? "border-[#b6d8c4] bg-[#edf7f0]"
                : "border-line bg-background"
            }`}
          >
            <p
              className={`flex items-center gap-1.5 text-sm font-semibold ${
                badge.earned ? "text-success" : "text-ink"
              }`}
            >
              {badge.earned ? (
                <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
              ) : null}
              {badge.title}
              <span className="sr-only">
                {badge.earned ? " (earned)" : " (not yet earned)"}
              </span>
            </p>
            <p className="mt-1 text-xs leading-5 text-muted">{badge.detail}</p>
          </li>
        ))}
      </ul>
      <p className="mt-4 text-sm text-muted">
        {reached.length > 0
          ? `Passed this year: ${reached
              .map(
                (mark) => `${money(mark.amount)} in ${monthName(mark.month)}`,
              )
              .join(" · ")}. `
          : ""}
        Next mark: {money(next.amount)}, {money(next.remaining)} away.
      </p>
    </section>
  );
}

export function YearByYear({ totals }: { totals: YearTotal[] }) {
  return (
    <section className="rounded-lg border border-line bg-panel shadow-sm">
      <div className="border-b border-line p-5">
        <h2 className="text-lg font-semibold text-ink">Year by year</h2>
        <p className="text-sm text-muted">
          Each year against the one before is measured over the months both
          have a figure for, so a part year is never set against a full one.
        </p>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[720px] border-collapse text-sm">
          <thead className="bg-background text-left text-xs uppercase tracking-[0.08em] text-muted">
            <tr>
              <th className="px-5 py-3 font-semibold">Year</th>
              <th className="px-5 py-3 text-right font-semibold">Total</th>
              <th className="px-5 py-3 text-right font-semibold">Months</th>
              <th className="px-5 py-3 text-right font-semibold">
                Average month
              </th>
              <th className="px-5 py-3 text-right font-semibold">Best month</th>
              <th className="px-5 py-3 text-right font-semibold">
                Against the year before
              </th>
            </tr>
          </thead>
          <tbody>
            {[...totals].reverse().map((row) => (
              <tr key={row.year} className="border-t border-line">
                <td className="px-5 py-3 font-medium text-ink">{row.year}</td>
                <td className="px-5 py-3 text-right font-mono text-ink">
                  {money(row.total)}
                </td>
                <td className="px-5 py-3 text-right font-mono text-muted">
                  {row.months}
                </td>
                <td className="px-5 py-3 text-right font-mono text-ink">
                  {money(row.average)}
                </td>
                <td className="px-5 py-3 text-right font-mono text-muted">
                  {money(row.best.amount)}
                  <span className="block text-xs">
                    {monthName(row.best.month)}
                  </span>
                </td>
                <td className="px-5 py-3 text-right font-mono">
                  {row.againstPriorYear ? (
                    <>
                      <span
                        className={
                          row.againstPriorYear.change >= 0
                            ? "text-success"
                            : "text-warning"
                        }
                      >
                        {signedMoney(row.againstPriorYear.change)}
                        {row.againstPriorYear.changePct !== undefined
                          ? ` (${signedPercent(row.againstPriorYear.changePct)})`
                          : ""}
                      </span>
                      <span className="block text-xs text-muted">
                        over the same{" "}
                        {plural(row.againstPriorYear.months, "month")}
                      </span>
                    </>
                  ) : (
                    <span className="text-muted">-</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
