// Static render of the My numbers entry screen: what a doctor sees on first
// paint. No browser, so this does not cover typing or saving.
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => undefined, refresh: () => undefined }),
}));
vi.mock("@/app/my-numbers/actions", () => ({
  saveMyMonth: async () => ({ ok: true, message: "" }),
  saveMyGoals: async () => ({ ok: true, message: "" }),
  deleteAllMyNumbers: async () => ({ ok: true, message: "" }),
}));

import { MyNumbersClient } from "@/app/my-numbers/my-numbers-client";

const base = {
  year: "2027",
  month: "2027-01",
  monthOptions: [
    { month: "2027-01", label: "January" },
    { month: "2027-02", label: "February" },
  ],
  days: [
    { date: "2027-01-04", amount: 9500, attendance: "Worked" },
    { date: "2027-01-05", amount: 4200.5, attendance: "Worked a half day" },
    { date: "2027-01-06", attendance: "Scheduled" },
    { date: "2027-01-07" },
  ],
};

function text(html: string) {
  return html
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;/g, "'")
    .replace(/\s+/g, " ");
}

describe("MyNumbersClient", () => {
  it("shows each day with its attendance hint and the figures on record", () => {
    const html = renderToStaticMarkup(
      <MyNumbersClient
        {...base}
        monthTotal={181000}
        goals={{ staffGoal: 2148528, masterGoal: 2258821 }}
        showMasterGoal
      />,
    );
    const shown = text(html);

    expect(shown).toContain("Mon, Jan 4 Worked");
    expect(shown).toContain("Tue, Jan 5 Worked a half day");
    expect(shown).toContain("Wed, Jan 6 Scheduled");
    expect(html).toMatch(/id="my-day-2027-01-04"[^>]*value="9500"/);
    expect(html).toMatch(/id="my-day-2027-01-07"[^>]*value=""/);
    // The running total of the daily figures, and how many are filled in.
    expect(shown).toContain("$13,701 2 days entered");
    expect(html).toContain('value="181000"');
    expect(shown).toContain("Staff budget basis");
    expect(shown).toContain("Master budget basis");
    expect(html).toContain('value="2258821"');
  });

  it("says plainly who can see which figures, including the one limit", () => {
    const shown = text(
      renderToStaticMarkup(<MyNumbersClient {...base} showMasterGoal />),
    );

    // The doctor's own entries stay theirs alone.
    expect(shown).toContain("What you enter yourself: only you.");
    expect(shown).toContain(
      "never appear in exports, the change log or notifications",
    );
    // S1P's figures are entered by the admin, who therefore sees them.
    expect(shown).toContain(
      "S1P's final monthly figures: you and the practice admin.",
    );
    expect(shown).toContain(
      "No other doctor, office manager or staff member can see yours.",
    );
    expect(shown).toContain(
      "whoever administers the practice's database account could read the stored figures directly",
    );
    expect(shown).toContain("Remove what I have entered");
  });

  it("points out S1P's final figure once the month has one", () => {
    const withFinal = text(
      renderToStaticMarkup(
        <MyNumbersClient
          {...base}
          officialTotal={181450}
          goalReference="2026: $1,790,000 over 12 months"
          showMasterGoal
        />,
      ),
    );

    expect(withFinal).toContain(
      "S1P's final figure for this month is $181,450 . That is the figure the page uses; what is entered here no longer counts for this month.",
    );
    expect(withFinal).toContain(
      "For reference, 2026: $1,790,000 over 12 months.",
    );

    const without = text(
      renderToStaticMarkup(<MyNumbersClient {...base} showMasterGoal />),
    );

    expect(without).not.toContain("That is the figure the page uses");
    // Either way the page says entering is optional and what it is for.
    expect(without).toContain("Optional. Track a month as it goes");
    expect(without).toContain(
      "they never count toward your totals, comparisons or marks: only S1P's final figure does",
    );
    expect(without).not.toContain("For reference");
  });

  it("offers a single goal to a login that cannot see the master budget", () => {
    const shown = text(
      renderToStaticMarkup(
        <MyNumbersClient {...base} showMasterGoal={false} />,
      ),
    );

    expect(shown).toContain("Annual goal");
    expect(shown).not.toContain("Master budget basis");
  });
});
