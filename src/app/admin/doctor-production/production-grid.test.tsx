// Static render of the admin grid for official doctor production: what the
// admin sees on first paint. Typing, pasting and saving need a browser.
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => undefined, refresh: () => undefined }),
}));
vi.mock("@/app/admin/doctor-production/actions", () => ({
  saveDoctorProduction: async () => ({ ok: true, message: "" }),
}));

import { ProductionGrid } from "@/app/admin/doctor-production/production-grid";

function text(html: string) {
  return html
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;/g, "'")
    .replace(/\s+/g, " ");
}

const html = renderToStaticMarkup(
  <ProductionGrid
    year="2027"
    doctors={[
      { id: "a", name: "Dr. Alpha" },
      { id: "b", name: "Dr. Bravo", note: "Last day Mar 31, 2027" },
    ]}
    figures={{
      "a|2027-01": 150000,
      "a|2027-02": 160500.5,
      "b|2027-01": 100000,
      "a|2026-01": 140000,
      "a|2026-02": 170000,
    }}
    practiceTotals={{ "2027-01": 251000, "2027-02": 400000 }}
    currentMonth="2027-03"
  />,
);
const shown = text(html);

describe("ProductionGrid", () => {
  it("shows a box per doctor per month with the figures on record", () => {
    expect(html).toMatch(/aria-label="Dr. Alpha, January 2027"[^>]*value="150,000"/);
    expect(html).toMatch(/aria-label="Dr. Alpha, February 2027"[^>]*value="160,500.50"/);
    expect(html).toMatch(/aria-label="Dr. Bravo, February 2027"[^>]*value=""/);
    expect(shown).toContain("Dr. Bravo Last day Mar 31, 2027");
    expect(shown).toContain("No unsaved changes");
  });

  it("locks months that have not happened yet", () => {
    // March is the current month and can be typed in; April cannot.
    expect(html).toContain(
      'aria-label="Dr. Alpha, March 2027" aria-invalid="false" class=',
    );
    expect(html).toContain(
      'aria-label="Dr. Alpha, April 2027" aria-invalid="false" disabled=""',
    );
  });

  it("totals each doctor and compares like for like with last year", () => {
    // Alpha: 310,500.50 this year against 310,000 for the same two months.
    expect(shown).toContain("$310,501 +$501 (+0.2%) same 2 months");
    // Bravo has no figures for last year to compare with.
    expect(shown).toContain("$100,000 -");
  });

  it("checks the doctors' total against the practice total and flags a gap", () => {
    // January: 250,000 against 251,000 is within tolerance.
    expect(shown).toContain("$251,000 -0.4%");
    expect(shown).not.toContain("-0.4% check");
    // February: 160,500 against 400,000 is not.
    expect(shown).toContain("$400,000 -59.9% check");
  });
});
