import Link from "next/link";
import { redirect } from "next/navigation";
import { CalendarDays, Download, Gauge, LineChart, Users } from "lucide-react";
import { MetricCard } from "@/components/metric-card";
import { StatusBadge } from "@/components/status-badge";
import { requireCurrentProfile } from "@/lib/auth";
import { getActiveMonth, getPracticeData } from "@/lib/data";
import { getDoctorDaysForYear, getDoctorRoster } from "@/lib/doctors";
import { money } from "@/lib/format";
import { canEditProduction, canViewInsights } from "@/lib/roles";
import type { DayType } from "@/lib/types";
import { doctorYearEnd, yearEndMonths, yearEndTotals } from "@/lib/year-end";

export const dynamic = "force-dynamic";

function days(value: number) {
  return (Math.round(value * 10) / 10).toFixed(1);
}

function optionalMoney(value: number | undefined) {
  return value === undefined ? "-" : money(value);
}

export default async function YearEndPage({
  searchParams,
}: {
  searchParams: Promise<{ year?: string }>;
}) {
  const profile = await requireCurrentProfile();

  if (!canViewInsights(profile.role)) {
    redirect("/");
  }

  const data = await getPracticeData();
  const params = await searchParams;
  const years = [
    ...new Set(data.monthlyGoals.map((goal) => goal.month.slice(0, 4))),
  ].sort();
  const activeYear = getActiveMonth(data.monthlyGoals).slice(0, 4);
  const year = params.year && years.includes(params.year) ? params.year : activeYear;
  const months = yearEndMonths(
    data.monthlyGoals,
    data.monthPlans,
    data.productionEntries,
    year,
  );
  const totals = yearEndTotals(months);
  // Each doctor's days are for admins and office managers.
  const showDoctors = canEditProduction(profile.role);
  const doctorRows = showDoctors
    ? doctorYearEnd(
        ...(await Promise.all([
          getDoctorRoster(profile.practiceId),
          getDoctorDaysForYear(profile.practiceId, year),
        ])),
        new Map<string, DayType>(
          data.monthPlans.flatMap((plan) =>
            plan.scheduledDays.map((day) => [day.date, day.dayType] as const),
          ),
        ),
        year,
      )
    : [];
  const doctorTotals = doctorRows.reduce(
    (sum, row) => ({
      contracted: sum.contracted + (row.contracted ?? 0),
      mth: sum.mth + row.worked.mth,
      friday: sum.friday + row.worked.friday,
      total: sum.total + row.worked.total,
      beyond: sum.beyond + (row.beyondContract ?? 0),
      out: sum.out + row.outWhenScheduled,
      added: sum.added + row.addedDays,
    }),
    { contracted: 0, mth: 0, friday: 0, total: 0, beyond: 0, out: 0, added: 0 },
  );
  const complete =
    totals.months === 12 &&
    totals.closedMonths === 12 &&
    totals.unconfirmedDays === 0;

  return (
    <main className="mx-auto flex max-w-7xl flex-col gap-6 px-4 py-6 sm:px-6 lg:px-8">
      <section className="flex flex-col gap-4 border-b border-line pb-6 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <StatusBadge tone={complete ? "good" : "warning"}>
              {complete ? "Year complete" : "Year in progress"}
            </StatusBadge>
            <StatusBadge tone="neutral">
              {totals.closedMonths} of {totals.months} months closed
            </StatusBadge>
            {totals.unconfirmedDays > 0 ? (
              <StatusBadge tone="warning">
                {totals.unconfirmedDays}{" "}
                {totals.unconfirmedDays === 1 ? "day" : "days"} awaiting doctor
                confirmation
              </StatusBadge>
            ) : null}
            {years.length > 1 ? (
              <span className="inline-flex gap-1">
                {years.map((option) => (
                  <Link
                    key={option}
                    href={`/year-end?year=${option}`}
                    className={
                      option === year
                        ? "rounded-lg bg-ink px-2.5 py-1 text-xs font-semibold text-white"
                        : "rounded-lg border border-line bg-panel px-2.5 py-1 text-xs font-semibold text-muted transition hover:bg-background hover:text-ink"
                    }
                  >
                    {option}
                  </Link>
                ))}
              </span>
            ) : null}
          </div>
          <h1 className="text-3xl font-semibold text-ink sm:text-4xl">
            {year} year-end report
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-muted sm:text-base">
            What the practice actually did: doctor-days worked and production
            per doctor-day, measured from daily entries and confirmed
            attendance. These are the figures next year&apos;s budget starts
            from.
          </p>
        </div>
        <div className="flex flex-col gap-2 sm:flex-row">
          <a
            href={`/export/year-end?year=${year}&part=months`}
            className="flex h-11 items-center justify-center gap-2 rounded-lg border border-line bg-panel px-4 text-sm font-semibold text-ink shadow-sm transition hover:bg-background"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            Months CSV
          </a>
          {showDoctors ? (
            <a
              href={`/export/year-end?year=${year}&part=doctors`}
              className="flex h-11 items-center justify-center gap-2 rounded-lg border border-line bg-panel px-4 text-sm font-semibold text-ink shadow-sm transition hover:bg-background"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              Doctors CSV
            </a>
          ) : null}
        </div>
      </section>

      <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <MetricCard
          title={`${year} production`}
          value={money(totals.production)}
          detail={`Official figures for the ${totals.closedMonths} closed ${
            totals.closedMonths === 1 ? "month" : "months"
          }, entries for the rest`}
          icon={<LineChart className="h-4 w-4" aria-hidden="true" />}
        />
        <MetricCard
          title="Per Mon-Thu doctor-day"
          value={optionalMoney(totals.rates.mth)}
          detail={`${money(totals.entryProduction.mth)} over ${days(
            totals.doctorDays.mth,
          )} doctor-days`}
          icon={<Gauge className="h-4 w-4" aria-hidden="true" />}
        />
        <MetricCard
          title="Per Friday doctor-day"
          value={optionalMoney(totals.rates.friday)}
          detail={`${money(totals.entryProduction.friday)} over ${days(
            totals.doctorDays.friday,
          )} doctor-days`}
          icon={<Gauge className="h-4 w-4" aria-hidden="true" />}
        />
        <MetricCard
          title="Doctors working per day"
          value={
            totals.averageDoctors.mth === undefined
              ? "-"
              : `${totals.averageDoctors.mth.toFixed(2)} Mon-Thu`
          }
          detail={
            totals.averageDoctors.friday === undefined
              ? "No Fridays on record"
              : `${totals.averageDoctors.friday.toFixed(2)} on Fridays · ${
                  totals.workdays.mth
                } + ${totals.workdays.friday} working days`
          }
          icon={<CalendarDays className="h-4 w-4" aria-hidden="true" />}
        />
      </section>

      <section className="rounded-lg border border-line bg-panel shadow-sm">
        <div className="border-b border-line p-5">
          <h2 className="text-lg font-semibold text-ink">Month by month</h2>
          <p className="text-sm text-muted">
            Rates divide each kind of day&apos;s entered production by the
            doctor-days worked on those days.
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[980px] border-collapse text-sm">
            <thead className="bg-background text-left text-xs uppercase tracking-[0.08em] text-muted">
              <tr>
                <th className="px-4 py-3 font-semibold">Month</th>
                <th className="px-4 py-3 text-right font-semibold">
                  Production
                </th>
                <th className="px-4 py-3 text-right font-semibold">
                  Mon-Thu doctor-days
                </th>
                <th className="px-4 py-3 text-right font-semibold">
                  Per Mon-Thu day
                </th>
                <th className="px-4 py-3 text-right font-semibold">
                  Friday doctor-days
                </th>
                <th className="px-4 py-3 text-right font-semibold">
                  Per Friday
                </th>
                <th className="px-4 py-3 font-semibold">Basis</th>
              </tr>
            </thead>
            <tbody>
              {months.map((month) => (
                <tr key={month.month} className="border-t border-line">
                  <td className="px-4 py-3 font-medium text-ink">
                    {month.label}
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-ink">
                    {month.production > 0 ? money(month.production) : "-"}
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-muted">
                    {month.doctorDays.mth > 0 ? days(month.doctorDays.mth) : "-"}
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-ink">
                    {month.doctorDays.mth > 0
                      ? money(month.entryProduction.mth / month.doctorDays.mth)
                      : "-"}
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-muted">
                    {month.doctorDays.friday > 0
                      ? days(month.doctorDays.friday)
                      : "-"}
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-ink">
                    {month.doctorDays.friday > 0
                      ? money(
                          month.entryProduction.friday / month.doctorDays.friday,
                        )
                      : "-"}
                  </td>
                  <td className="px-4 py-3 text-xs text-muted">
                    {month.entryDays === 0
                      ? month.production > 0
                        ? "Month total only"
                        : "No entries"
                      : [
                          month.closed ? "Closed" : "Open",
                          month.tracksDoctors
                            ? month.unconfirmedDays > 0
                              ? `${month.unconfirmedDays} unconfirmed`
                              : "doctors confirmed"
                            : "headcount",
                        ].join(" · ")}
                  </td>
                </tr>
              ))}
              <tr className="border-t-2 border-line font-semibold">
                <td className="px-4 py-3 text-ink">{year}</td>
                <td className="px-4 py-3 text-right font-mono text-ink">
                  {money(totals.production)}
                </td>
                <td className="px-4 py-3 text-right font-mono text-muted">
                  {days(totals.doctorDays.mth)}
                </td>
                <td className="px-4 py-3 text-right font-mono text-ink">
                  {optionalMoney(totals.rates.mth)}
                </td>
                <td className="px-4 py-3 text-right font-mono text-muted">
                  {days(totals.doctorDays.friday)}
                </td>
                <td className="px-4 py-3 text-right font-mono text-ink">
                  {optionalMoney(totals.rates.friday)}
                </td>
                <td className="px-4 py-3" />
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      {showDoctors ? (
        <section className="rounded-lg border border-line bg-panel shadow-sm">
          <div className="flex items-start justify-between gap-4 border-b border-line p-5">
            <div>
              <h2 className="text-lg font-semibold text-ink">
                Days worked by doctor
              </h2>
              <p className="max-w-2xl text-sm text-muted">
                Confirmed attendance only. Visible to admins and office
                managers.
              </p>
            </div>
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-background text-muted">
              <Users className="h-5 w-5" aria-hidden="true" />
            </div>
          </div>
          {doctorRows.length === 0 ? (
            <p className="p-5 text-sm text-muted">
              No doctor has contracted days or confirmed attendance on record
              for {year}.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[900px] border-collapse text-sm">
                <thead className="bg-background text-left text-xs uppercase tracking-[0.08em] text-muted">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Doctor</th>
                    <th className="px-4 py-3 text-right font-semibold">
                      Contract
                    </th>
                    <th className="px-4 py-3 text-right font-semibold">
                      Mon-Thu
                    </th>
                    <th className="px-4 py-3 text-right font-semibold">
                      Fridays
                    </th>
                    <th className="px-4 py-3 text-right font-semibold">
                      Days worked
                    </th>
                    <th className="px-4 py-3 text-right font-semibold">
                      Against contract
                    </th>
                    <th className="px-4 py-3 text-right font-semibold">
                      Out when scheduled
                    </th>
                    <th className="px-4 py-3 text-right font-semibold">
                      Added days
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {doctorRows.map((row) => (
                    <tr key={row.doctor.id} className="border-t border-line">
                      <td className="px-4 py-3 font-medium text-ink">
                        {row.doctor.fullName}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-muted">
                        {row.contracted ?? "Not set"}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-muted">
                        {days(row.worked.mth)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-muted">
                        {days(row.worked.friday)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-semibold text-ink">
                        {days(row.worked.total)}
                      </td>
                      <td
                        className={`px-4 py-3 text-right font-mono ${
                          row.beyondContract === undefined
                            ? "text-muted"
                            : row.beyondContract >= 0
                              ? "text-success"
                              : "text-danger"
                        }`}
                      >
                        {row.beyondContract === undefined
                          ? "-"
                          : `${row.beyondContract >= 0 ? "+" : "-"}${days(
                              Math.abs(row.beyondContract),
                            )}`}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-muted">
                        {days(row.outWhenScheduled)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-muted">
                        {days(row.addedDays)}
                      </td>
                    </tr>
                  ))}
                  <tr className="border-t-2 border-line font-semibold">
                    <td className="px-4 py-3 text-ink">All doctors</td>
                    <td className="px-4 py-3 text-right font-mono text-muted">
                      {doctorTotals.contracted}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-muted">
                      {days(doctorTotals.mth)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-muted">
                      {days(doctorTotals.friday)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-ink">
                      {days(doctorTotals.total)}
                    </td>
                    <td
                      className={`px-4 py-3 text-right font-mono ${
                        doctorTotals.beyond >= 0 ? "text-success" : "text-danger"
                      }`}
                    >
                      {doctorTotals.beyond >= 0 ? "+" : "-"}
                      {days(Math.abs(doctorTotals.beyond))}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-muted">
                      {days(doctorTotals.out)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-muted">
                      {days(doctorTotals.added)}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          )}
        </section>
      ) : null}

      <section className="rounded-lg border border-line bg-panel p-5 shadow-sm">
        <h2 className="text-lg font-semibold text-ink">How to read this</h2>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-sm leading-6 text-muted">
          <li>
            Production is the official S1P figure for closed months and the
            sum of daily entries for open ones. The per-doctor-day rates use
            daily entries throughout, since official figures are monthly.
          </li>
          {totals.monthsWithoutDailyDetail > 0 ? (
            <li>
              {totals.monthsWithoutDailyDetail}{" "}
              {totals.monthsWithoutDailyDetail === 1 ? "month has" : "months have"}{" "}
              a production total but no daily entries, so{" "}
              {totals.monthsWithoutDailyDetail === 1 ? "it adds" : "they add"}{" "}
              nothing to the rates or doctor-days.
            </li>
          ) : null}
          {totals.headcountMonths > 0 ? (
            <li>
              {totals.headcountMonths}{" "}
              {totals.headcountMonths === 1 ? "month was" : "months were"}{" "}
              planned by headcount: the doctor-days are exact, but there is no
              record of which doctors worked them.
            </li>
          ) : null}
          {totals.entryProduction.unscheduled > 0 ? (
            <li>
              {money(totals.entryProduction.unscheduled)} was entered on days
              with no schedule row, so no doctor count; it is in production
              but not in the rates.
            </li>
          ) : null}
          <li>
            &quot;Against contract&quot; is days worked minus the year&apos;s
            contracted days, so it only settles once the year is complete.
          </li>
        </ul>
      </section>
    </main>
  );
}
