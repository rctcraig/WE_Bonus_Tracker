// Static renders of the Insights sections added for the two budgets: what
// each shows, and what it shows to whom.
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => undefined, refresh: () => undefined }),
}));
vi.mock("@/app/insights/actions", () => ({
  saveBudgetRates: async () => ({ ok: true, message: "" }),
}));

import {
  BudgetBridgeSection,
  type BridgeRow,
} from "@/app/insights/budget-bridge-section";
import { DoctorDaysSection } from "@/app/insights/doctor-days-section";
import { bridgeMonth, summarizeBridge } from "@/lib/budget-bridge";
import { doctorPaces } from "@/lib/doctor-pace";
import type { Doctor, DoctorDay } from "@/lib/types";

const rates = { mth: 9889, friday: 5649 };

function text(html: string) {
  return html
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;/g, "'")
    .replace(/\s+/g, " ");
}

function row(
  month: string,
  label: string,
  production: number,
  mth: number,
  friday: number,
  staffGoal: number,
  masterGoal: number | undefined,
  isForecast = false,
): BridgeRow {
  const bridged = bridgeMonth(
    { month, production, doctorDays: { mth, friday }, staffGoal, masterGoal },
    rates,
  );

  if (!bridged) throw new Error("expected a bridge row");

  return { ...bridged, label, isForecast };
}

describe("BudgetBridgeSection", () => {
  const rows = [
    row("2027-01", "January", 760_000, 68, 12, 719_000, 756_000),
    row("2027-02", "February", 700_000, 66, 12, 746_000, 784_000, true),
  ];
  const summary = summarizeBridge(rows, rates);

  it("explains the gap to both budgets as productivity plus days", () => {
    const shown = text(
      renderToStaticMarkup(
        <BudgetBridgeSection
          year="2027"
          canEdit
          rates={rates}
          rows={rows}
          summary={summary}
          annualStaffGoal={9_405_461}
          annualMasterGoal={9_888_585}
        />,
      ),
    );

    expect(shown).toContain("$9,889 per Monday-Thursday doctor-day");
    // January: 68 + 12 x 0.5712 = 74.9 equivalent days at $10,153 each.
    expect(shown).toContain("74.9 68 Mon-Thu + 12 Fri");
    expect(shown).toContain("$10,153");
    // 68 x 9,889 + 12 x 5,649 = 740,240 at budget rates. Productivity is
    // 760,000 - 740,240; days are 740,240 minus each goal.
    expect(shown).toContain("+$19,760");
    expect(shown).toContain("+$21,240 +2.1 days");
    expect(shown).toContain("-$15,760 -1.6 days");
    expect(shown).toContain("February forecast");
    // (9,888,585 - 9,405,461) / 9,889 = 48.9 extra days over the year.
    expect(shown).toContain("49 this year");
    expect(shown).toContain("a Friday counts as 0.57 of a day");
    expect(shown).toContain("Change budget rates");
  });

  it("asks for the rates before showing anything, and only offers the form to editors", () => {
    const asManager = text(
      renderToStaticMarkup(
        <BudgetBridgeSection
          year="2027"
          canEdit
          rows={[]}
          annualStaffGoal={0}
          reference={{ year: 2026, mth: 9208.4, friday: 5104.2 }}
        />,
      ),
    );
    const asDoctor = text(
      renderToStaticMarkup(
        <BudgetBridgeSection
          year="2027"
          canEdit={false}
          rows={[]}
          annualStaffGoal={0}
        />,
      ),
    );

    expect(asManager).toContain("Save rates");
    expect(asManager).toContain(
      "2026 entries in the tracker ran $9,208 per Monday-Thursday doctor-day and $5,104 per Friday doctor-day",
    );
    expect(asDoctor).not.toContain("Save rates");
    expect(asDoctor).toContain("An admin or office manager can enter the rates.");
  });

  it("says so when rates exist but no month has doctor-days yet", () => {
    const shown = text(
      renderToStaticMarkup(
        <BudgetBridgeSection
          year="2027"
          canEdit={false}
          rates={rates}
          rows={[]}
          annualStaffGoal={9_405_461}
        />,
      ),
    );

    expect(shown).toContain("No months in 2027 have both production and doctor-days");
    expect(shown).not.toContain("Change budget rates");
  });
});

describe("DoctorDaysSection", () => {
  const doctors: Doctor[] = [
    {
      id: "a",
      fullName: "Dr. Alpha",
      shortName: "Alpha",
      sortOrder: 1,
      usualDays: [1, 1, 1, 1, 0],
      contractedDays: { "2027": 261 },
    },
    {
      id: "b",
      fullName: "Dr. Bravo",
      shortName: "Bravo",
      sortOrder: 2,
      usualDays: [1, 1, 1, 1, 0],
      contractedDays: {},
    },
  ];
  const days: DoctorDay[] = [
    { doctorId: "a", date: "2027-01-04", scheduled: 1, worked: 1 },
    { doctorId: "a", date: "2027-01-05", scheduled: 1, worked: 0.5 },
    { doctorId: "a", date: "2027-01-06", scheduled: 1 },
    { doctorId: "b", date: "2027-01-04", scheduled: 1, worked: 1 },
  ];

  it("lists each doctor's days against contract pace", () => {
    const { asOf, paces } = doctorPaces(doctors, days, "2027");
    const shown = text(
      renderToStaticMarkup(
        <DoctorDaysSection year="2027" asOf={asOf} paces={paces} />,
      ),
    );

    expect(shown).toContain("through Jan 5");
    // Alpha: 261 contract, 1.5 worked, 3 weekdays elapsed so 3.0 expected.
    expect(shown).toContain("Dr. Alpha 261 1.5 3.0 -1.5 1.0");
    // Bravo has no contract entered: days but no pace.
    expect(shown).toContain("Dr. Bravo Not set 1.0 - - 0.0");
    expect(shown).toContain("All doctors 261 2.5 3.0 -1.5 1.0");
  });

  it("renders nothing when there is no doctor data to show", () => {
    expect(
      renderToStaticMarkup(<DoctorDaysSection year="2027" paces={[]} />),
    ).toBe("");
  });
});
