import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import {
  ProductionGrid,
  type GridDoctor,
} from "@/app/admin/doctor-production/production-grid";
import { StatusBadge } from "@/components/status-badge";
import { requireCurrentProfile } from "@/lib/auth";
import { currentPracticeMonth, getPracticeData } from "@/lib/data";
import { getDoctorProduction } from "@/lib/doctor-production";
import { getDoctorRoster } from "@/lib/doctors";
import { compactDate } from "@/lib/format";
import { monthYearLabel } from "@/lib/my-history";
import { canManageDoctorProduction } from "@/lib/roles";

export const dynamic = "force-dynamic";

export default async function DoctorProductionPage({
  searchParams,
}: {
  searchParams: Promise<{ year?: string }>;
}) {
  const profile = await requireCurrentProfile();

  // Per-doctor production is for admins only; office managers see the roster
  // and attendance but not these figures.
  if (!canManageDoctorProduction(profile.role)) {
    redirect("/");
  }

  const params = await searchParams;
  const currentMonth = currentPracticeMonth();
  const currentYear = Number(currentMonth.slice(0, 4));
  const [doctors, figures, data] = await Promise.all([
    getDoctorRoster(profile.practiceId),
    getDoctorProduction(profile.practiceId),
    getPracticeData({ includeMasterGoals: false }),
  ]);
  const firstYear = Math.min(
    currentYear - 2,
    ...figures.map((figure) => Number(figure.month.slice(0, 4))),
  );
  const years = Array.from(
    { length: currentYear - firstYear + 1 },
    (_, index) => String(firstYear + index),
  );
  const selectedYear =
    params.year && years.includes(params.year)
      ? params.year
      : String(currentYear);
  const previousYear = String(Number(selectedYear) - 1);
  const yearFigures = figures.filter((figure) =>
    figure.month.startsWith(`${selectedYear}-`),
  );
  // A doctor is listed for a year they worked any part of, or already have a
  // figure in, so someone who has left drops off later years on their own.
  const gridDoctors: GridDoctor[] = doctors
    .filter(
      (doctor) =>
        yearFigures.some((figure) => figure.doctorId === doctor.id) ||
        ((!doctor.lastDay || doctor.lastDay >= `${selectedYear}-01-01`) &&
          (!doctor.firstDay || doctor.firstDay <= `${selectedYear}-12-31`)),
    )
    .map((doctor) => ({
      id: doctor.id,
      name: doctor.fullName,
      note: doctor.lastDay
        ? `Last day ${compactDate(doctor.lastDay)}, ${doctor.lastDay.slice(0, 4)}`
        : undefined,
    }));
  const latestMonth = figures.map((figure) => figure.month).sort().at(-1);

  return (
    <main className="mx-auto flex max-w-[1720px] flex-col gap-6 px-4 py-6 sm:px-6 lg:px-8">
      <section className="border-b border-line pb-6">
        <Link
          href="/admin"
          className="mb-3 inline-flex items-center gap-1.5 text-sm font-medium text-muted underline-offset-4 hover:text-ink hover:underline"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Admin
        </Link>
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <StatusBadge tone="neutral">Admins only</StatusBadge>
          <StatusBadge tone={latestMonth ? "good" : "warning"}>
            {latestMonth
              ? `Entered through ${monthYearLabel(latestMonth)}`
              : "Nothing entered yet"}
          </StatusBadge>
          <span className="inline-flex flex-wrap gap-1">
            {years.map((year) => (
              <Link
                key={year}
                href={`/admin/doctor-production?year=${year}`}
                className={
                  year === selectedYear
                    ? "rounded-lg bg-ink px-2.5 py-1 text-xs font-semibold text-white"
                    : "rounded-lg border border-line bg-panel px-2.5 py-1 text-xs font-semibold text-muted transition hover:bg-background hover:text-ink"
                }
              >
                {year}
              </Link>
            ))}
          </span>
        </div>
        <h1 className="text-3xl font-semibold text-ink sm:text-4xl">
          Doctor production
        </h1>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-muted sm:text-base">
          Each doctor&apos;s adjusted production for the month, from S1P&apos;s
          Doctor Production report, entered once the month is final. These are
          the figures behind every opted-in doctor&apos;s My numbers page. Each
          doctor sees only their own; office managers and staff see none of
          them.
        </p>
      </section>

      <section className="rounded-lg border border-line bg-panel shadow-sm">
        {gridDoctors.length > 0 ? (
          <ProductionGrid
            // Remount per year so the boxes always show that year's figures.
            key={selectedYear}
            year={selectedYear}
            doctors={gridDoctors}
            figures={Object.fromEntries(
              figures
                .filter(
                  (figure) =>
                    figure.month.startsWith(`${selectedYear}-`) ||
                    figure.month.startsWith(`${previousYear}-`),
                )
                .map((figure) => [
                  `${figure.doctorId}|${figure.month}`,
                  figure.amount,
                ]),
            )}
            practiceTotals={Object.fromEntries(
              data.monthlyGoals
                .filter(
                  (goal) =>
                    goal.month.startsWith(`${selectedYear}-`) &&
                    goal.officialS1PActual !== undefined,
                )
                .map((goal) => [goal.month, goal.officialS1PActual as number]),
            )}
            currentMonth={currentMonth}
          />
        ) : (
          <p className="p-5 text-sm text-muted">
            No doctors on the roster worked in {selectedYear}. Add them on the
            Admin page first.
          </p>
        )}
      </section>

      <section className="rounded-lg border border-line bg-panel p-5 shadow-sm">
        <h2 className="text-lg font-semibold text-ink">How to enter a month</h2>
        <ul className="mt-2 max-w-3xl list-disc space-y-1 pl-5 text-sm leading-6 text-muted">
          <li>
            In Acumen, open Production, then Doctor Production, with Show Data
            set to Proforma and the date range covering the month.
          </li>
          <li>
            Type each doctor&apos;s figure into their box for the month. Dollar
            signs and commas are fine. A blank box means no figure.
          </li>
          <li>
            To fill several months at once, copy one doctor&apos;s row from the
            report or a spreadsheet and paste it into the first month it
            covers.
          </li>
          <li>
            The doctors&apos; total is set against S1P&apos;s official practice
            total where the tracker has one. They normally sit within about
            half a percent of each other (the report&apos;s CBCT and fee lines
            are not doctors); a gap over 2% is flagged to check for a typing
            slip.
          </li>
          <li>
            A doctor who has left still needs a roster record, with a last
            day, for their months to be entered. Without it the doctors&apos;
            total runs short of the practice total and the average doctor
            figure on My numbers leaves them out.
          </li>
          <li>
            A corrected figure simply replaces the old one. {yearFigures.length}{" "}
            {yearFigures.length === 1 ? "figure is" : "figures are"} on record
            for {selectedYear}.
          </li>
        </ul>
      </section>
    </main>
  );
}
