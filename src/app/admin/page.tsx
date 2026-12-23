import {
  MailPlus,
  ScrollText,
  ShieldCheck,
  Stethoscope,
  Table2,
  Users,
} from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { DoctorRoster } from "@/app/admin/doctor-roster";
import { InviteForm } from "@/app/admin/invite-form";
import { SendSetupLinkButton } from "@/app/admin/send-setup-link-button";
import { MetricCard } from "@/components/metric-card";
import { StatusBadge } from "@/components/status-badge";
import { requireCurrentProfile } from "@/lib/auth";
import { getDoctorRoster } from "@/lib/doctors";
import {
  assignableRolesFor,
  canInvite,
  canManageDoctorProduction,
  roleLabels,
} from "@/lib/roles";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import type { Role } from "@/lib/types";

export const dynamic = "force-dynamic";

type ProfileRow = {
  user_id: string;
  full_name: string;
  role: Role;
  notifications_enabled: boolean;
  created_at: string;
};

type PracticeUser = ProfileRow & {
  email: string | null;
  emailConfirmed: boolean;
  lastSignInAt: string | null;
};

type AuditEventRow = {
  id: string;
  created_at: string;
  actor_user_id: string | null;
  event_type: string;
  table_name: string;
  reason: string | null;
  before_data: Record<string, unknown> | null;
  after_data: Record<string, unknown> | null;
};

const auditEventLabels: Record<string, string> = {
  month_closed: "Month closed",
  month_reopened: "Month reopened",
  month_setup_created: "Month setup created",
  month_setup_saved: "Month setup saved",
  production_entries_saved: "Production saved",
  attendance_confirmed: "Doctor attendance confirmed",
  budget_rates_saved: "Budget rates saved",
  goals_locked: "Goals locked",
  goals_unlocked: "Goals unlocked",
  goal_adjusted: "Goal adjusted",
  doctor_added: "Doctor added",
  doctor_saved: "Doctor saved",
  doctor_removed: "Doctor removed",
  doctor_production_saved: "Doctor production saved",
  production_entry_deleted: "Production deleted",
  profitability_status_set: "Profitability set",
  drive_for_nine_created: "Drive for Nine created",
  drive_for_nine_updated: "Drive for Nine updated",
};

function auditEventLabel(eventType: string) {
  return auditEventLabels[eventType] ?? eventType.replaceAll("_", " ");
}

function auditEventDetail(event: AuditEventRow) {
  const payload = event.after_data ?? event.before_data;
  const parts: string[] = [];

  if (payload && !Array.isArray(payload)) {
    if (typeof payload.month === "string") {
      parts.push(payload.month);
    } else if (Array.isArray(payload.months) && payload.months.length > 0) {
      parts.push(
        payload.months.length === 1
          ? String(payload.months[0])
          : `${payload.months.length} months of ${String(payload.year)}`,
      );
    } else if (typeof payload.year === "number") {
      parts.push(String(payload.year));
    } else if (typeof payload.doctor === "string") {
      parts.push(payload.doctor);
    } else if (typeof payload.work_date === "string") {
      parts.push(payload.work_date);
    } else if (
      event.table_name === "production_entries" ||
      event.table_name === "doctor_days"
    ) {
      const dates = Object.keys(payload);

      if (dates.length === 1) {
        parts.push(dates[0]);
      } else if (dates.length > 1) {
        parts.push(`${dates.length} days`);
      }
    }
  }

  if (event.reason) {
    parts.push(event.reason);
  }

  return parts.join(" - ");
}

const auditTimestamp = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/Chicago",
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
});

export default async function AdminPage() {
  const currentProfile = await requireCurrentProfile();

  if (!canInvite(currentProfile.role)) {
    redirect("/");
  }

  const assignableRoles = assignableRolesFor(currentProfile.role);
  const admin = getSupabaseAdminClient();
  const { data, error } = await admin
    .from("profiles")
    .select("user_id,full_name,role,notifications_enabled,created_at")
    .eq("practice_id", currentProfile.practiceId)
    .order("role", { ascending: true })
    .order("full_name", { ascending: true });
  const { data: authUsersData, error: authUsersError } =
    await admin.auth.admin.listUsers({ page: 1, perPage: 1000 });
  const { data: auditData } = await admin
    .from("audit_events")
    .select(
      "id,created_at,actor_user_id,event_type,table_name,reason,before_data,after_data",
    )
    .eq("practice_id", currentProfile.practiceId)
    .order("created_at", { ascending: false })
    .limit(50);
  const auditEvents = (auditData ?? []) as AuditEventRow[];
  // This page is already limited to admins and office managers, the roles
  // allowed to see per-doctor schedules and contracted days.
  const doctors = await getDoctorRoster(currentProfile.practiceId);
  const practiceYear = Number(
    new Intl.DateTimeFormat("en-US", {
      timeZone: "America/Chicago",
      year: "numeric",
    }).format(new Date()),
  );

  const profiles = (data ?? []) as ProfileRow[];
  const nameByUserId = new Map(
    profiles.map((profile) => [profile.user_id, profile.full_name]),
  );
  const authUsersById = new Map(
    (authUsersData?.users ?? []).map((user) => [user.id, user]),
  );
  const practiceUsers: PracticeUser[] = profiles.map((profile) => {
    const authUser = authUsersById.get(profile.user_id);

    return {
      ...profile,
      email: authUser?.email ?? null,
      emailConfirmed: Boolean(authUser?.email_confirmed_at),
      lastSignInAt: authUser?.last_sign_in_at ?? null,
    };
  });
  return (
    <main className="mx-auto flex max-w-7xl flex-col gap-6 px-4 py-6 sm:px-6 lg:px-8">
      <section className="border-b border-line pb-6">
        <div className="mb-3 flex flex-wrap gap-2">
          <StatusBadge tone="neutral">
            Signed in as {roleLabels[currentProfile.role]}
          </StatusBadge>
          <StatusBadge tone={assignableRoles.length ? "good" : "neutral"}>
            {assignableRoles.length ? "Invites enabled" : "View only"}
          </StatusBadge>
          {error ? <StatusBadge tone="danger">Profile load issue</StatusBadge> : null}
          {authUsersError ? (
            <StatusBadge tone="danger">Auth user load issue</StatusBadge>
          ) : null}
        </div>
        <h1 className="text-3xl font-semibold text-ink sm:text-4xl">Admin</h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-muted">
          Invite-only access for Wichita Endodontics. Admins can invite office
          managers, doctors, leadership, and future staff users; office managers
          can invite doctors, leadership, and staff.
        </p>
      </section>

      <section className="grid gap-4 md:grid-cols-2">
        <MetricCard
          title="Active profiles"
          value={profiles.length.toString()}
          detail="Supabase Auth-backed users"
          icon={<Users className="h-4 w-4" aria-hidden="true" />}
        />
        <MetricCard
          title="Invite roles"
          value={assignableRoles.length.toString()}
          detail={
            assignableRoles.length
              ? assignableRoles.map((role) => roleLabels[role]).join(", ")
              : "No invite permission"
          }
          icon={<ShieldCheck className="h-4 w-4" aria-hidden="true" />}
          tone={assignableRoles.length ? "good" : "neutral"}
        />
      </section>

      <section>
        <div className="rounded-lg border border-line bg-panel p-5 shadow-sm">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="text-lg font-semibold text-ink">Invite a user</h2>
              <p className="mt-1 text-sm text-muted">
                New users receive an email link that sends them to password
                setup.
              </p>
            </div>
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-background text-muted">
              <MailPlus className="h-5 w-5" aria-hidden="true" />
            </div>
          </div>

          {assignableRoles.length ? (
            <InviteForm roles={assignableRoles} />
          ) : (
            <div className="mt-5 rounded-lg border border-line bg-background px-4 py-3 text-sm text-muted">
              Your current role can view access settings, but only admins and
              office managers can send invites.
            </div>
          )}
        </div>
      </section>

      <section className="rounded-lg border border-line bg-panel p-5 shadow-sm">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold text-ink">Doctors</h2>
            <p className="mt-1 max-w-2xl text-sm text-muted">
              The roster behind doctor-by-doctor planning in Setup and the
              attendance check-off at production entry. Contracted days and
              each doctor&apos;s days are visible to admins and office managers
              only.
            </p>
          </div>
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-background text-muted">
            <Stethoscope className="h-5 w-5" aria-hidden="true" />
          </div>
        </div>
        <DoctorRoster
          doctors={doctors}
          years={[practiceYear, practiceYear + 1]}
          logins={profiles.map((profile) => ({
            userId: profile.user_id,
            name: `${profile.full_name} (${roleLabels[profile.role]})`,
          }))}
        />
      </section>

      {canManageDoctorProduction(currentProfile.role) ? (
        <section className="rounded-lg border border-line bg-panel p-5 shadow-sm">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-lg font-semibold text-ink">
                Doctor production
              </h2>
              <p className="mt-1 max-w-2xl text-sm text-muted">
                Enter each doctor&apos;s monthly production once S1P&apos;s
                figures are final. It feeds My numbers for the doctors who
                have it switched on. Admins only.
              </p>
            </div>
            <Link
              href="/admin/doctor-production"
              className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-lg bg-ink px-4 text-sm font-semibold text-white shadow-sm transition hover:bg-[#3a332b]"
            >
              <Table2 className="h-4 w-4" aria-hidden="true" />
              Enter monthly figures
            </Link>
          </div>
        </section>
      ) : null}

      <section className="rounded-lg border border-line bg-panel shadow-sm">
        <div className="border-b border-line p-5">
          <h2 className="text-lg font-semibold text-ink">Practice users</h2>
          <p className="text-sm text-muted">
            Send a fresh setup link when an invite expires or a user needs to
            reset their password.
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[980px] border-collapse text-sm">
            <thead className="bg-background text-left text-xs uppercase tracking-[0.08em] text-muted">
              <tr>
                <th className="px-5 py-3 font-semibold">Name</th>
                <th className="px-5 py-3 font-semibold">Email</th>
                <th className="px-5 py-3 font-semibold">Role</th>
                <th className="px-5 py-3 font-semibold">Status</th>
                <th className="px-5 py-3 font-semibold">Access</th>
                <th className="px-5 py-3 font-semibold">Setup</th>
              </tr>
            </thead>
            <tbody>
              {practiceUsers.map((profile) => (
                <tr key={profile.user_id} className="border-t border-line">
                  <td className="px-5 py-3 font-medium text-ink">
                    {profile.full_name}
                  </td>
                  <td className="px-5 py-3 text-muted">
                    {profile.email ?? "No email"}
                  </td>
                  <td className="px-5 py-3 text-muted">
                    {roleLabels[profile.role]}
                  </td>
                  <td className="px-5 py-3">
                    <StatusBadge
                      tone={profile.emailConfirmed ? "good" : "warning"}
                    >
                      {profile.emailConfirmed ? "Active" : "Invite pending"}
                    </StatusBadge>
                  </td>
                  <td className="px-5 py-3 text-muted">
                    {profile.role === "admin" || profile.role === "manager"
                      ? "Can save and invite"
                      : profile.role === "staff"
                        ? "Future staff view"
                        : "View only"}
                  </td>
                  <td className="px-5 py-3">
                    <SendSetupLinkButton userId={profile.user_id} />
                  </td>
                </tr>
              ))}
              {!profiles.length ? (
                <tr className="border-t border-line">
                  <td className="px-5 py-8 text-muted" colSpan={6}>
                    No profiles found yet.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </section>

      <section className="rounded-lg border border-line bg-panel shadow-sm">
        <div className="flex items-start justify-between gap-4 border-b border-line p-5">
          <div>
            <h2 className="text-lg font-semibold text-ink">Change log</h2>
            <p className="text-sm text-muted">
              The most recent 50 tracked changes: goals, production, month
              close-outs, and campaigns.
            </p>
          </div>
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-background text-muted">
            <ScrollText className="h-5 w-5" aria-hidden="true" />
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] border-collapse text-sm">
            <thead className="bg-background text-left text-xs uppercase tracking-[0.08em] text-muted">
              <tr>
                <th className="px-5 py-3 font-semibold">When</th>
                <th className="px-5 py-3 font-semibold">Who</th>
                <th className="px-5 py-3 font-semibold">Event</th>
                <th className="px-5 py-3 font-semibold">Details</th>
              </tr>
            </thead>
            <tbody>
              {auditEvents.map((event) => (
                <tr key={event.id} className="border-t border-line">
                  <td className="whitespace-nowrap px-5 py-3 text-muted">
                    {auditTimestamp.format(new Date(event.created_at))}
                  </td>
                  <td className="px-5 py-3 font-medium text-ink">
                    {event.actor_user_id
                      ? (nameByUserId.get(event.actor_user_id) ?? "Former user")
                      : "System"}
                  </td>
                  <td className="px-5 py-3 text-ink">
                    {auditEventLabel(event.event_type)}
                  </td>
                  <td className="px-5 py-3 text-muted">
                    {auditEventDetail(event) || "-"}
                  </td>
                </tr>
              ))}
              {!auditEvents.length ? (
                <tr className="border-t border-line">
                  <td className="px-5 py-8 text-muted" colSpan={4}>
                    No tracked changes yet. Saves, close-outs, and reopenings
                    will appear here.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </section>
    </main>
  );
}
