// Static renders of the goal lock and adjustment panel: what it offers in
// each state. No browser, so clicks are not covered here.
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => undefined, refresh: () => undefined }),
}));
vi.mock("@/app/history/goal-actions", () => ({
  lockGoals: async () => ({ ok: true, message: "" }),
  unlockGoals: async () => ({ ok: true, message: "" }),
  recordGoalAdjustment: async () => ({ ok: true, message: "" }),
}));

import {
  GoalAdjustmentsPanel,
  type GoalYearOption,
} from "@/app/history/goal-adjustments-panel";

const openMonths = [
  { month: "2027-07", label: "July" },
  { month: "2027-08", label: "August" },
];

function year(overrides: Partial<GoalYearOption> = {}): GoalYearOption {
  return {
    year: "2027",
    locked: false,
    monthCount: 12,
    openMonths,
    ...overrides,
  };
}

function text(html: string) {
  return html
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;/g, "'")
    .replace(/\s+/g, " ");
}

describe("GoalAdjustmentsPanel", () => {
  it("offers to lock a complete year and nothing else", () => {
    const shown = text(
      renderToStaticMarkup(
        <GoalAdjustmentsPanel
          years={[year()]}
          initialYear="2027"
          canUnlock
          showMaster
        />,
      ),
    );

    expect(shown).toContain("Not locked · 12 of 12 months set up");
    expect(shown).toContain("Lock 2027 goals");
    expect(shown).not.toContain("Record an adjustment");
    expect(shown).not.toContain("Unlock");
  });

  it("will not lock a year that is missing months", () => {
    const html = renderToStaticMarkup(
      <GoalAdjustmentsPanel
        years={[year({ monthCount: 9 })]}
        initialYear="2027"
        canUnlock={false}
        showMaster
      />,
    );

    expect(text(html)).toContain("Set up all twelve months in Setup before locking.");
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>[\s\S]*?Lock 2027 goals/);
  });

  it("shows the adjustment form for a locked year, with unlock for admins", () => {
    const shown = text(
      renderToStaticMarkup(
        <GoalAdjustmentsPanel
          years={[year({ locked: true })]}
          initialYear="2027"
          canUnlock
          showMaster
        />,
      ),
    );

    expect(shown).toContain("Goals locked");
    expect(shown).toContain("Record an adjustment");
    expect(shown).toContain("Staff and master Staff goal Master goal");
    expect(shown).toContain(
      "Associate step-up Contract-day change Correction Other",
    );
    expect(shown).toContain("July August");
    expect(shown).toContain("Unlock 2027 goals (admin)");
    expect(shown).not.toContain("Lock 2027 goals");
  });

  it("offers only the staff goal, and no unlock, to a manager without the master budget", () => {
    const shown = text(
      renderToStaticMarkup(
        <GoalAdjustmentsPanel
          years={[year({ locked: true })]}
          initialYear="2027"
          canUnlock={false}
          showMaster={false}
        />,
      ),
    );

    expect(shown).toContain("Staff goal");
    expect(shown).not.toContain("Master goal");
    expect(shown).not.toContain("Staff and master");
    expect(shown).not.toContain("Unlock");
  });

  it("says so when a locked year has no open months left", () => {
    const shown = text(
      renderToStaticMarkup(
        <GoalAdjustmentsPanel
          years={[year({ locked: true, openMonths: [] })]}
          initialYear="2027"
          canUnlock={false}
          showMaster
        />,
      ),
    );

    expect(shown).toContain("Every month of 2027 is closed");
    expect(shown).not.toContain("Record adjustment");
  });
});
