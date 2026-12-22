import { SetupClient } from "@/app/setup/setup-client";
import { requireCurrentProfile } from "@/lib/auth";
import { getActiveMonth, getPracticeData } from "@/lib/data";
import { getDoctorDaysForMonth, getDoctorRoster } from "@/lib/doctors";
import { canEditProduction, canViewMasterGoal } from "@/lib/roles";

export const dynamic = "force-dynamic";

export default async function SetupPage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string }>;
}) {
  const currentProfile = await requireCurrentProfile();
  const showMasterGoal = canViewMasterGoal(currentProfile.role);
  const data = await getPracticeData({ includeMasterGoals: showMasterGoal });
  const params = await searchParams;
  const activeMonth = getActiveMonth(data.monthlyGoals);
  const selectedMonth =
    params.month && /^\d{4}-(0[1-9]|1[0-2])$/.test(params.month)
      ? params.month
      : activeMonth;

  // Per-doctor schedules are for admins and office managers. Everyone else
  // gets an empty roster and keeps seeing day totals only.
  const canEditSetup = canEditProduction(currentProfile.role);
  const [doctors, doctorDays] = canEditSetup
    ? await Promise.all([
        getDoctorRoster(currentProfile.practiceId),
        getDoctorDaysForMonth(currentProfile.practiceId, selectedMonth),
      ])
    : [[], []];

  return (
    <SetupClient
      // Remount per month: the draft and the per-doctor days both belong to
      // one month.
      key={selectedMonth}
      canEditSetup={canEditSetup}
      doctors={doctors}
      doctorDays={doctorDays}
      lockedYears={data.lockedYears}
      goals={data.monthlyGoals}
      initialMonth={selectedMonth}
      plans={data.monthPlans}
      productionEntries={data.productionEntries}
      showMasterGoal={showMasterGoal}
    />
  );
}
