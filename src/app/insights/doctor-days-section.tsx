import { compactDate } from "@/lib/format";
import type { DoctorPace } from "@/lib/doctor-pace";

type DoctorDaysSectionProps = {
  year: string;
  asOf?: string;
  paces: DoctorPace[];
};

function days(value: number) {
  return (Math.round(value * 10) / 10).toFixed(1);
}

// Shown to admins and office managers only: the page passes no data, and so
// renders nothing here, for anyone else.
export function DoctorDaysSection({ year, asOf, paces }: DoctorDaysSectionProps) {
  if (paces.length === 0) {
    return null;
  }

  const totals = paces.reduce(
    (sum, pace) => ({
      contracted: sum.contracted + (pace.contracted ?? 0),
      worked: sum.worked + pace.worked,
      scheduledAhead: sum.scheduledAhead + pace.scheduledAhead,
      expected: sum.expected + (pace.expectedToDate ?? 0),
      // Only doctors with a contract have a pace to total.
      difference: sum.difference + (pace.difference ?? 0),
    }),
    { contracted: 0, worked: 0, scheduledAhead: 0, expected: 0, difference: 0 },
  );
  const anyPace = paces.some((pace) => pace.difference !== undefined);

  return (
    <section className="rounded-lg border border-line bg-panel p-5 shadow-sm">
      <h2 className="text-lg font-semibold text-ink">
        Doctor days against contract
      </h2>
      <p className="max-w-2xl text-sm text-muted">
        Days worked come only from attendance confirmed at entry
        {asOf ? `, through ${compactDate(asOf)}` : ""}. Contract pace spreads
        each doctor&apos;s {year} contracted days evenly across the weekdays
        they are here. Visible to admins and office managers only.
      </p>
      <div className="mt-5 overflow-x-auto">
        <table className="w-full min-w-[720px] border-collapse text-sm">
          <thead className="bg-background text-left text-xs uppercase tracking-[0.08em] text-muted">
            <tr>
              <th className="px-4 py-3 font-semibold">Doctor</th>
              <th className="px-4 py-3 text-right font-semibold">Contract</th>
              <th className="px-4 py-3 text-right font-semibold">Worked</th>
              <th className="px-4 py-3 text-right font-semibold">
                Contract pace
              </th>
              <th className="px-4 py-3 text-right font-semibold">
                Ahead / behind
              </th>
              <th className="px-4 py-3 text-right font-semibold">
                Scheduled ahead
              </th>
            </tr>
          </thead>
          <tbody>
            {paces.map((pace) => (
              <tr key={pace.doctor.id} className="border-t border-line">
                <td className="px-4 py-3 font-medium text-ink">
                  {pace.doctor.fullName}
                </td>
                <td className="px-4 py-3 text-right font-mono text-muted">
                  {pace.contracted === undefined ? "Not set" : pace.contracted}
                </td>
                <td className="px-4 py-3 text-right font-mono text-ink">
                  {days(pace.worked)}
                </td>
                <td className="px-4 py-3 text-right font-mono text-muted">
                  {pace.expectedToDate === undefined
                    ? "-"
                    : days(pace.expectedToDate)}
                </td>
                <td
                  className={`px-4 py-3 text-right font-mono ${
                    pace.difference === undefined
                      ? "text-muted"
                      : pace.difference >= 0
                        ? "text-success"
                        : "text-danger"
                  }`}
                >
                  {pace.difference === undefined
                    ? "-"
                    : `${pace.difference >= 0 ? "+" : "-"}${days(
                        Math.abs(pace.difference),
                      )}`}
                </td>
                <td className="px-4 py-3 text-right font-mono text-muted">
                  {days(pace.scheduledAhead)}
                </td>
              </tr>
            ))}
            <tr className="border-t-2 border-line font-semibold">
              <td className="px-4 py-3 text-ink">All doctors</td>
              <td className="px-4 py-3 text-right font-mono text-muted">
                {totals.contracted}
              </td>
              <td className="px-4 py-3 text-right font-mono text-ink">
                {days(totals.worked)}
              </td>
              <td className="px-4 py-3 text-right font-mono text-muted">
                {anyPace ? days(totals.expected) : "-"}
              </td>
              <td
                className={`px-4 py-3 text-right font-mono ${
                  !anyPace
                    ? "text-muted"
                    : totals.difference >= 0
                      ? "text-success"
                      : "text-danger"
                }`}
              >
                {anyPace
                  ? `${totals.difference >= 0 ? "+" : "-"}${days(
                      Math.abs(totals.difference),
                    )}`
                  : "-"}
              </td>
              <td className="px-4 py-3 text-right font-mono text-muted">
                {days(totals.scheduledAhead)}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>
  );
}
