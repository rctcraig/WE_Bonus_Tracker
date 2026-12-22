"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { saveBudgetRates } from "@/app/insights/actions";
import type { BudgetRates } from "@/lib/budget-bridge";
import { money } from "@/lib/format";

type BudgetRatesFormProps = {
  year: number;
  rates?: BudgetRates;
  // Last year's actual production per doctor-day, where the tracker has it.
  reference?: { year: number; mth?: number; friday?: number };
};

export function BudgetRatesForm({ year, rates, reference }: BudgetRatesFormProps) {
  const router = useRouter();
  const [open, setOpen] = useState(!rates);
  const [mthRate, setMthRate] = useState(rates ? String(rates.mth) : "");
  const [fridayRate, setFridayRate] = useState(rates ? String(rates.friday) : "");
  const [status, setStatus] = useState<{
    tone: "good" | "danger";
    message: string;
  } | null>(null);
  const [isPending, startTransition] = useTransition();

  function submit() {
    setStatus(null);
    startTransition(async () => {
      const result = await saveBudgetRates({
        year,
        mthRate: Number(mthRate),
        fridayRate: Number(fridayRate),
      });

      setStatus({ tone: result.ok ? "good" : "danger", message: result.message });

      if (result.ok) {
        setOpen(false);
        router.refresh();
      }
    });
  }

  if (!open) {
    return (
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="h-9 rounded-lg border border-line bg-panel px-3 text-sm font-semibold text-ink transition hover:bg-background"
        >
          Change budget rates
        </button>
        <span role="status" aria-live="polite" className="text-sm font-medium text-success">
          {status?.tone === "good" ? status.message : ""}
        </span>
      </div>
    );
  }

  return (
    <div className="rounded-lg border border-line bg-background p-4">
      <p className="text-sm font-semibold text-ink">
        {year} budget: production per doctor-day
      </p>
      <p className="mt-1 max-w-2xl text-sm text-muted">
        The rates the {year} budget was built on. Both budgets use the same
        rates and differ only in how many doctor-days they assume.
        {reference?.mth !== undefined
          ? ` For reference, ${reference.year} entries in the tracker ran ${money(
              reference.mth,
            )} per Monday-Thursday doctor-day${
              reference.friday !== undefined
                ? ` and ${money(reference.friday)} per Friday doctor-day`
                : ""
            }.`
          : ""}
      </p>
      <div className="mt-3 flex flex-wrap items-end gap-3">
        <label className="text-sm font-medium text-ink">
          Monday-Thursday
          <input
            type="number"
            min="0"
            step="0.01"
            value={mthRate}
            onChange={(event) => setMthRate(event.target.value)}
            className="mt-1 block h-10 w-40 rounded-lg border border-line bg-white px-3 text-right font-mono text-ink"
          />
        </label>
        <label className="text-sm font-medium text-ink">
          Friday
          <input
            type="number"
            min="0"
            step="0.01"
            value={fridayRate}
            onChange={(event) => setFridayRate(event.target.value)}
            className="mt-1 block h-10 w-40 rounded-lg border border-line bg-white px-3 text-right font-mono text-ink"
          />
        </label>
        <button
          type="button"
          onClick={submit}
          disabled={isPending}
          className="h-10 rounded-lg bg-ink px-4 text-sm font-semibold text-white shadow-sm transition hover:bg-[#3a332b] disabled:cursor-not-allowed disabled:opacity-60"
        >
          {isPending ? "Saving" : "Save rates"}
        </button>
        {rates ? (
          <button
            type="button"
            onClick={() => setOpen(false)}
            disabled={isPending}
            className="h-10 rounded-lg border border-line bg-panel px-4 text-sm font-semibold text-ink transition hover:bg-background"
          >
            Cancel
          </button>
        ) : null}
      </div>
      {status?.tone === "danger" ? (
        <p role="alert" className="mt-3 text-sm font-medium text-danger">
          {status.message}
        </p>
      ) : null}
    </div>
  );
}
