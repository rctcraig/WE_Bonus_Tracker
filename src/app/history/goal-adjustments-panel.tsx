"use client";

import { Lock, LockOpen, PencilLine } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import {
  lockGoals,
  recordGoalAdjustment,
  unlockGoals,
} from "@/app/history/goal-actions";
import { StatusBadge } from "@/components/status-badge";
import {
  goalAdjustmentKindLabels,
  goalAdjustmentKinds,
} from "@/lib/goal-adjustments";
import type { GoalAdjustmentKind, GoalBasis } from "@/lib/types";

export type GoalYearOption = {
  year: string;
  locked: boolean;
  // How many of the year's twelve months are set up.
  monthCount: number;
  // Open months, the only ones an adjustment can apply to.
  openMonths: { month: string; label: string }[];
};

type GoalAdjustmentsPanelProps = {
  years: GoalYearOption[];
  initialYear: string;
  canUnlock: boolean;
  // Whether this user may see, and so adjust, the master budget.
  showMaster: boolean;
};

const fieldClass =
  "mt-1 h-11 w-full rounded-lg border border-line bg-white px-3 text-sm text-ink disabled:bg-background disabled:text-muted";
const labelClass =
  "text-xs font-medium uppercase tracking-[0.08em] text-muted";

export function GoalAdjustmentsPanel({
  years,
  initialYear,
  canUnlock,
  showMaster,
}: GoalAdjustmentsPanelProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [year, setYear] = useState(initialYear);
  const selected = years.find((option) => option.year === year);
  const [basis, setBasis] = useState<GoalBasis | "both">(
    showMaster ? "both" : "staff",
  );
  const [kind, setKind] = useState<GoalAdjustmentKind>("associate_step_up");
  const [fromMonth, setFromMonth] = useState("");
  const [toMonth, setToMonth] = useState("");
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const [unlockReason, setUnlockReason] = useState("");
  const [status, setStatus] = useState<{
    tone: "good" | "danger";
    message: string;
  } | null>(null);
  const openMonths = selected?.openMonths ?? [];
  // Default the range to the first open month through the last.
  const from = fromMonth || openMonths[0]?.month || "";
  const to = toMonth || openMonths.at(-1)?.month || "";

  function selectYear(next: string) {
    setYear(next);
    setFromMonth("");
    setToMonth("");
    setStatus(null);
  }

  function run(
    action: () => Promise<{ ok: boolean; message: string }>,
    onSuccess?: () => void,
  ) {
    setStatus(null);
    startTransition(async () => {
      const result = await action();

      setStatus({
        tone: result.ok ? "good" : "danger",
        message: result.message,
      });

      if (result.ok) {
        onSuccess?.();
        router.refresh();
      }
    });
  }

  function submitLock() {
    if (
      !window.confirm(
        `Lock the ${year} goals? The monthly goals become the original budget and can then only change through logged adjustments.`,
      )
    ) {
      return;
    }

    run(() => lockGoals({ year: Number(year) }));
  }

  function submitUnlock() {
    run(
      () => unlockGoals({ year: Number(year), reason: unlockReason }),
      () => setUnlockReason(""),
    );
  }

  function submitAdjustment() {
    run(
      () =>
        recordGoalAdjustment({
          basis,
          kind,
          fromMonth: from,
          toMonth: to,
          amountPerMonth: Number(amount),
          reason,
        }),
      () => {
        setAmount("");
        setReason("");
      },
    );
  }

  if (!selected) {
    return null;
  }

  return (
    <div className="rounded-lg border border-line bg-panel p-5 shadow-sm">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-ink">Goals for the year</h2>
          <p className="mt-1 max-w-2xl text-sm text-muted">
            Lock a year once its monthly goals are agreed. After that the
            goals change only through adjustments recorded here, each with a
            reason, such as a new associate being credentialed or a change to
            a doctor&apos;s contracted days.
          </p>
        </div>
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-background text-muted">
          <PencilLine className="h-5 w-5" aria-hidden="true" />
        </div>
      </div>

      <div className="mt-5 flex flex-wrap items-end gap-3">
        <div>
          <label className={labelClass} htmlFor="goal-year">
            Year
          </label>
          <select
            id="goal-year"
            value={year}
            disabled={isPending}
            onChange={(event) => selectYear(event.target.value)}
            className={`${fieldClass} w-32 font-semibold`}
          >
            {years.map((option) => (
              <option key={option.year} value={option.year}>
                {option.year}
              </option>
            ))}
          </select>
        </div>
        <div className="pb-2.5">
          <StatusBadge tone={selected.locked ? "good" : "neutral"}>
            {selected.locked
              ? "Goals locked"
              : `Not locked · ${selected.monthCount} of 12 months set up`}
          </StatusBadge>
        </div>
        {!selected.locked ? (
          <button
            type="button"
            onClick={submitLock}
            disabled={isPending || selected.monthCount < 12}
            className="flex h-11 items-center justify-center gap-2 rounded-lg bg-ink px-4 text-sm font-semibold text-white shadow-sm transition hover:bg-[#3a332b] disabled:cursor-not-allowed disabled:opacity-60"
          >
            <Lock className="h-4 w-4" aria-hidden="true" />
            Lock {year} goals
          </button>
        ) : null}
      </div>
      {!selected.locked && selected.monthCount < 12 ? (
        <p className="mt-2 text-sm text-muted">
          Set up all twelve months in Setup before locking.
        </p>
      ) : null}

      {selected.locked ? (
        <div className="mt-6 border-t border-line pt-5">
          <h3 className="text-sm font-semibold text-ink">
            Record an adjustment
          </h3>
          {openMonths.length === 0 ? (
            <p className="mt-2 text-sm text-muted">
              Every month of {year} is closed, so there is nothing left to
              adjust.
            </p>
          ) : (
            <>
              <div className="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
                <div>
                  <label className={labelClass} htmlFor="adjust-basis">
                    Goal
                  </label>
                  <select
                    id="adjust-basis"
                    value={basis}
                    disabled={isPending || !showMaster}
                    onChange={(event) =>
                      setBasis(event.target.value as GoalBasis | "both")
                    }
                    className={fieldClass}
                  >
                    {showMaster ? (
                      <option value="both">Staff and master</option>
                    ) : null}
                    <option value="staff">Staff goal</option>
                    {showMaster ? (
                      <option value="master">Master goal</option>
                    ) : null}
                  </select>
                </div>
                <div>
                  <label className={labelClass} htmlFor="adjust-kind">
                    Kind
                  </label>
                  <select
                    id="adjust-kind"
                    value={kind}
                    disabled={isPending}
                    onChange={(event) =>
                      setKind(event.target.value as GoalAdjustmentKind)
                    }
                    className={fieldClass}
                  >
                    {goalAdjustmentKinds.map((option) => (
                      <option key={option} value={option}>
                        {goalAdjustmentKindLabels[option]}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className={labelClass} htmlFor="adjust-from">
                    From
                  </label>
                  <select
                    id="adjust-from"
                    value={from}
                    disabled={isPending}
                    onChange={(event) => setFromMonth(event.target.value)}
                    className={fieldClass}
                  >
                    {openMonths.map((option) => (
                      <option key={option.month} value={option.month}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className={labelClass} htmlFor="adjust-to">
                    Through
                  </label>
                  <select
                    id="adjust-to"
                    value={to}
                    disabled={isPending}
                    onChange={(event) => setToMonth(event.target.value)}
                    className={fieldClass}
                  >
                    {openMonths.map((option) => (
                      <option key={option.month} value={option.month}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className={labelClass} htmlFor="adjust-amount">
                    Amount per month
                  </label>
                  <input
                    id="adjust-amount"
                    type="number"
                    step="0.01"
                    value={amount}
                    disabled={isPending}
                    placeholder="e.g. 77000 or -9889"
                    onChange={(event) => setAmount(event.target.value)}
                    className={`${fieldClass} text-right font-mono`}
                  />
                </div>
              </div>
              <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end">
                <div className="flex-1">
                  <label className={labelClass} htmlFor="adjust-reason">
                    Reason
                  </label>
                  <input
                    id="adjust-reason"
                    type="text"
                    value={reason}
                    disabled={isPending}
                    placeholder="What changed, and when"
                    onChange={(event) => setReason(event.target.value)}
                    className={fieldClass}
                  />
                </div>
                <button
                  type="button"
                  onClick={submitAdjustment}
                  disabled={isPending}
                  className="h-11 rounded-lg bg-ink px-4 text-sm font-semibold text-white shadow-sm transition hover:bg-[#3a332b] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {isPending ? "Saving" : "Record adjustment"}
                </button>
              </div>
              <p className="mt-2 text-xs text-muted">
                The amount is added to each month from the first through the
                last; use a minus sign to lower a goal. Adjustments are
                permanent: to undo one, record the opposite as a correction.
              </p>
            </>
          )}

          {canUnlock ? (
            <div className="mt-6 flex flex-col gap-3 border-t border-line pt-5 sm:flex-row sm:items-end">
              <div className="flex-1">
                <label className={labelClass} htmlFor="unlock-reason">
                  Unlock {year} goals (admin) - reason
                </label>
                <input
                  id="unlock-reason"
                  type="text"
                  value={unlockReason}
                  disabled={isPending}
                  onChange={(event) => setUnlockReason(event.target.value)}
                  className={fieldClass}
                />
              </div>
              <button
                type="button"
                onClick={submitUnlock}
                disabled={isPending}
                className="flex h-11 items-center justify-center gap-2 rounded-lg border border-line bg-panel px-4 text-sm font-semibold text-ink transition hover:bg-background disabled:cursor-not-allowed disabled:opacity-60"
              >
                <LockOpen className="h-4 w-4" aria-hidden="true" />
                Unlock
              </button>
            </div>
          ) : null}
        </div>
      ) : null}

      <div role="status" aria-live="polite" className="mt-4">
        {status ? (
          <p
            className={
              status.tone === "good"
                ? "rounded-lg border border-[#b6d8c4] bg-[#edf7f0] px-3 py-2 text-sm font-medium text-success"
                : "rounded-lg border border-[#f3bbb5] bg-[#fff0ee] px-3 py-2 text-sm font-medium text-danger"
            }
          >
            {status.message}
          </p>
        ) : null}
      </div>
    </div>
  );
}
