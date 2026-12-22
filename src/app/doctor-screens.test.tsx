// Renders the doctor-attendance screens to static HTML with realistic props.
// There is no browser here, so this covers what each screen shows on first
// paint (chips, status text, what is hidden from whom), not clicks.
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => undefined, refresh: () => undefined }),
  usePathname: () => "/entry",
}));
vi.mock("@/app/setup/actions", () => ({
  saveMonthSetup: async () => ({ ok: true, message: "" }),
}));
vi.mock("@/app/entry/actions", () => ({
  saveProductionEntries: async () => ({ ok: true, message: "" }),
  deleteProductionEntry: async () => ({ ok: true, message: "" }),
}));
vi.mock("@/app/admin/doctor-actions", () => ({
  saveDoctor: async () => ({ ok: true, message: "" }),
  deleteDoctor: async () => ({ ok: true, message: "" }),
}));
vi.mock("@/app/history/actions", () => ({
  closeMonth: async () => ({ ok: true, message: "" }),
  reopenMonth: async () => ({ ok: true, message: "" }),
}));

import { DoctorRoster } from "@/app/admin/doctor-roster";
import { EntryClient } from "@/app/entry/entry-client";
import { MonthClosePanel } from "@/app/history/month-close-panel";
import { SetupClient } from "@/app/setup/setup-client";
import type { Doctor, DoctorDay, MonthPlan, MonthlyGoal } from "@/lib/types";

const doctors: Doctor[] = [
  {
    id: "a",
    fullName: "Dr. Alpha",
    shortName: "Alpha",
    sortOrder: 1,
    usualDays: [1, 1, 1, 1, 0],
    contractedDays: { "2027": 200 },
  },
  {
    id: "b",
    fullName: "Dr. Bravo",
    shortName: "Bravo",
    sortOrder: 2,
    usualDays: [1, 1, 1, 0.5, 1],
    contractedDays: {},
  },
  {
    id: "gone",
    fullName: "Dr. Gone",
    shortName: "Gone",
    sortOrder: 3,
    lastDay: "2026-12-10",
    usualDays: [1, 1, 1, 1, 0],
    contractedDays: {},
  },
];

// Jan 4 (Mon) is confirmed with Bravo out; Jan 5 (Tue) is only scheduled.
const doctorDays: DoctorDay[] = [
  { doctorId: "a", date: "2027-01-04", scheduled: 1, worked: 1 },
  { doctorId: "b", date: "2027-01-04", scheduled: 1, worked: 0 },
  { doctorId: "a", date: "2027-01-05", scheduled: 1 },
  { doctorId: "b", date: "2027-01-05", scheduled: 0.5 },
];

const goals: MonthlyGoal[] = [
  { month: "2026-12", label: "December", staffGoal: 1000000, closed: false },
  {
    month: "2027-01",
    label: "January",
    staffGoal: 719000,
    masterGoal: 756000,
    closed: false,
  },
];

const plans: MonthPlan[] = [
  {
    month: "2026-12",
    tracksDoctors: false,
    plannedWorkdayCount: 1,
    plannedProductionDates: ["2026-12-01"],
    avgMthDoctorDay: 9285,
    avgFridayDoctorDay: 5304,
    scheduledDays: [
      { date: "2026-12-01", dayType: "mth", doctors: 6, originalDoctors: 6 },
    ],
  },
  {
    month: "2027-01",
    tracksDoctors: true,
    plannedWorkdayCount: 2,
    plannedProductionDates: ["2027-01-04", "2027-01-05"],
    avgMthDoctorDay: 9285,
    avgFridayDoctorDay: 5304,
    scheduledDays: [
      {
        date: "2027-01-04",
        dayType: "mth",
        doctors: 1,
        originalDoctors: 2,
        attendanceConfirmed: true,
      },
      {
        date: "2027-01-05",
        dayType: "mth",
        doctors: 1.5,
        originalDoctors: 1.5,
        attendanceConfirmed: false,
      },
    ],
  },
];

function text(html: string) {
  return html
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;/g, "'")
    .replace(/\s+/g, " ");
}

describe("Setup", () => {
  it("shows a doctor-planned month with chips and locks confirmed days", () => {
    const html = renderToStaticMarkup(
      <SetupClient
        canEditSetup
        goals={goals}
        initialMonth="2027-01"
        plans={plans}
        productionEntries={[]}
        showMasterGoal
        doctors={doctors}
        doctorDays={doctorDays}
        lockedYears={[]}
      />,
    );
    const shown = text(html);

    expect(shown).toContain("Doctors in");
    expect(shown).toContain("Generate from usual weeks");
    expect(shown).toContain("1 doctor worked · confirmed at entry");
    expect(shown).toContain("1.5 doctors scheduled");
    expect(shown).toContain("Bravo ½");
    // The doctor who left in December is not offered in January.
    expect(shown).not.toContain("Gone");
    // The open day has toggle buttons; the confirmed day is read-only.
    expect(html).toContain('aria-label="Alpha, Tue, Jan 5: in"');
    expect(html).not.toContain('aria-label="Alpha, Mon, Jan 4: in"');
    expect(shown).toContain("Master goal");
  });

  it("keeps a headcount month as it was, with the switch offered", () => {
    const shown = text(
      renderToStaticMarkup(
        <SetupClient
          canEditSetup
          goals={goals}
          initialMonth="2026-12"
          plans={plans}
          productionEntries={[]}
          showMasterGoal={false}
          doctors={doctors}
          doctorDays={[]}
          lockedYears={[]}
        />,
      ),
    );

    expect(shown).toContain("Current");
    expect(shown).not.toContain("Doctors in");
    expect(shown).toContain("Plan this month by doctor");
    expect(shown).not.toContain("Master goal");
  });

  it("shows no doctor features to a viewer without the roster", () => {
    const shown = text(
      renderToStaticMarkup(
        <SetupClient
          canEditSetup={false}
          goals={goals}
          initialMonth="2027-01"
          plans={plans}
          productionEntries={[]}
          showMasterGoal={false}
          doctors={[]}
          doctorDays={[]}
          lockedYears={[]}
        />,
      ),
    );

    expect(shown).not.toContain("Alpha");
    expect(shown).not.toContain("Plan this month by doctor");
    expect(shown).toContain("Current");
  });

  it("defaults a brand-new month to doctor planning once a roster exists", () => {
    const shown = text(
      renderToStaticMarkup(
        <SetupClient
          canEditSetup
          goals={goals}
          initialMonth="2027-02"
          plans={plans}
          productionEntries={[]}
          showMasterGoal
          doctors={doctors}
          doctorDays={[]}
          lockedYears={[]}
        />,
      ),
    );

    expect(shown).toContain("Generate from usual weeks");
    expect(shown).toContain("No dates yet");
  });
});

describe("Setup with locked goals", () => {
  const lockedGoals: MonthlyGoal[] = [
    goals[0],
    {
      ...goals[1],
      // Original 719,000 / 756,000, each lifted by a 77,000 adjustment.
      staffGoal: 796000,
      masterGoal: 833000,
      baseStaffGoal: 719000,
      baseMasterGoal: 756000,
    },
  ];

  it("shows the original budget read-only and the goal in force", () => {
    const html = renderToStaticMarkup(
      <SetupClient
        canEditSetup
        goals={lockedGoals}
        initialMonth="2027-01"
        plans={plans}
        productionEntries={[]}
        showMasterGoal
        doctors={doctors}
        doctorDays={doctorDays}
        lockedYears={["2027"]}
      />,
    );
    const shown = text(html);

    // The inputs hold the originals, disabled; the card shows what is in force.
    expect(html).toMatch(/<input[^>]*disabled=""[^>]*value="719000"/);
    expect(html).toMatch(/<input[^>]*disabled=""[^>]*value="756000"/);
    expect(shown).toContain("Staff goal $796,000");
    expect(shown).toContain(
      "Original budget, locked. The goal in force is $796,000 after adjustments.",
    );
    expect(shown).toContain("In force: $833,000 after adjustments.");
    // The schedule itself stays editable.
    expect(html).toContain('aria-label="Alpha, Tue, Jan 5: in"');
  });

  it("leaves another year's goals editable", () => {
    const html = renderToStaticMarkup(
      <SetupClient
        canEditSetup
        goals={lockedGoals}
        initialMonth="2026-12"
        plans={plans}
        productionEntries={[]}
        showMasterGoal={false}
        doctors={doctors}
        doctorDays={[]}
        lockedYears={["2027"]}
      />,
    );

    expect(html).not.toMatch(/<input[^>]*disabled=""[^>]*value="1000000"/);
    expect(html).toMatch(/<input[^>]*value="1000000"/);
  });
});

describe("Entry", () => {
  const base = {
    activeMonth: "2027-01",
    canEditProduction: true,
    monthOptions: [
      { closed: false, hasEntries: true, label: "January", month: "2027-01" },
    ],
    selectedMonth: "2027-01",
    selectedMonthClosed: false,
    selectedMonthLabel: "January",
    draftDate: "2027-01-06",
  };
  const entries = [
    { date: "2027-01-04", totalProduction: 30000, creditAdjustments: 0 },
    { date: "2027-01-05", totalProduction: 28000, creditAdjustments: 0 },
  ];

  it("shows confirmed, unconfirmed and new rows differently", () => {
    const html = renderToStaticMarkup(
      <EntryClient
        {...base}
        initialEntries={entries}
        attendance={{ doctors, doctorDays, confirmedDates: ["2027-01-04"] }}
      />,
    );
    const shown = text(html);

    expect(shown).toContain("Doctors who worked");
    expect(shown).toContain("1 doctor Confirmed");
    expect(shown).toContain("1.5 doctors Not confirmed Confirm");
    // The blank draft row for the next day.
    expect(shown).toContain("0 doctors Confirms when you save");
    expect(shown).toContain("1 saved day still needs the doctors confirmed");
    // A confirmed absence shows as out, not as the schedule.
    expect(html).toContain('aria-label="Bravo, Mon, Jan 4: out"');
    expect(html).toContain('aria-label="Bravo, Tue, Jan 5: half day"');
  });

  it("shows no doctor column for a headcount month or a viewer", () => {
    const shown = text(
      renderToStaticMarkup(
        <EntryClient {...base} initialEntries={entries} attendance={null} />,
      ),
    );

    expect(shown).not.toContain("Doctors who worked");
    expect(shown).not.toContain("Alpha");
  });
});

describe("Admin roster and month close", () => {
  it("lists doctors with usual week, range and contract days", () => {
    const shown = text(
      renderToStaticMarkup(
        <DoctorRoster
          doctors={[
            { ...doctors[0], linkedUserId: "u1", personalTrackingEnabled: true },
            ...doctors.slice(1),
          ]}
          years={[2026, 2027]}
          logins={[{ userId: "u1", name: "Alpha Login (Admin)" }]}
        />,
      ),
    );

    expect(shown).toContain("Dr. Alpha (Alpha)");
    expect(shown).toContain("Mon, Tue, Wed, Thu · Current");
    expect(shown).toContain("2026: no contract days set · 2027: 200 days");
    expect(shown).toContain("Mon, Tue, Wed, Thu ½, Fri");
    expect(shown).toContain("Last day Dec 10, 2026");
    expect(shown).toContain("Login: Alpha Login (Admin) · My numbers on");
    expect(shown).toContain("No login linked");
    expect(shown).toContain("Add doctor");
  });

  it("warns and disables closing while days are unconfirmed", () => {
    const html = renderToStaticMarkup(
      <MonthClosePanel
        canReopen
        months={[
          {
            month: "2027-01",
            label: "January",
            closed: false,
            staffGoal: 719000,
            suggestedActual: 58000,
            unconfirmedDates: ["2027-01-05"],
          },
        ]}
      />,
    );

    expect(text(html)).toContain(
      "1 day still needs the doctors confirmed on the Entry page before this month can be closed: Jan 5.",
    );
    expect(html).toMatch(
      /<button[^>]*disabled=""[^>]*>[\s\S]*Close January 2027/,
    );
  });
});
