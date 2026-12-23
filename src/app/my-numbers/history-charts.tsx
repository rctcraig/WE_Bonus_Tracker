"use client";

import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
} from "react";
import { money } from "@/lib/format";
import { MONTH_NAMES } from "@/lib/my-history";

// Two charts for My numbers: how far the year's running total sits ahead of or
// behind last year's, and each month against the same month last year. The
// selected year is the one colored series; everything else is context, drawn
// in neutrals. The figures behind both are in the month-by-month table below.

const COLOR = {
  current: "#0f766e",
  previous: "#8c867b",
  ink: "#26221d",
  muted: "#64615a",
  grid: "#ebe8df",
  axis: "#dfddd5",
  zero: "#a8a196",
  band: "#f7f6f2",
};
const HEIGHT = 248;
const MARGIN = { top: 14, right: 12, bottom: 26, left: 50 };
const SHORT_MONTHS = MONTH_NAMES.map((name) => name.slice(0, 3));

type Series = (number | undefined)[];

// The chart is drawn at its real pixel width so text never scales. Before the
// first measurement (and in tests) it uses a sensible default.
function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(640);

  useEffect(() => {
    const element = ref.current;

    if (!element || typeof ResizeObserver === "undefined") {
      return;
    }

    const observer = new ResizeObserver(([entry]) => {
      setWidth(Math.max(280, Math.round(entry.contentRect.width)));
    });

    observer.observe(element);

    return () => observer.disconnect();
  }, []);

  return { ref, width };
}

function compactMoney(value: number) {
  if (value >= 1_000_000) {
    return `$${(value / 1_000_000).toFixed(value % 1_000_000 === 0 ? 0 : 1)}M`;
  }

  return value >= 1_000 ? `$${Math.round(value / 1_000)}K` : `$${value}`;
}

function signed(value: number) {
  return `${value >= 0 ? "+" : "-"}${money(Math.abs(value))}`;
}

function signedCompact(value: number) {
  return value === 0
    ? "$0"
    : `${value > 0 ? "+" : "-"}${compactMoney(Math.abs(value))}`;
}

const STEPS = [
  5_000, 10_000, 25_000, 50_000, 100_000, 250_000, 500_000, 1_000_000,
  2_500_000, 5_000_000,
];

// Round tick values from `low` (zero or below) to `high` in about four steps.
function ticksBetween(low: number, high: number) {
  const span = Math.max(high - low, 1);
  const step =
    STEPS.find((candidate) => span / candidate <= 4.5) ?? STEPS[STEPS.length - 1];
  const first = Math.floor(low / step) * step;
  const last = Math.max(first + step, Math.ceil(high / step) * step);

  return Array.from(
    { length: Math.round((last - first) / step) + 1 },
    (_, index) => first + index * step,
  );
}

function geometry(width: number, low: number, high: number) {
  const plotWidth = width - MARGIN.left - MARGIN.right;
  const plotHeight = HEIGHT - MARGIN.top - MARGIN.bottom;
  const band = plotWidth / 12;

  return {
    band,
    bottom: MARGIN.top + plotHeight,
    x: (index: number) => MARGIN.left + (index + 0.5) * band,
    y: (value: number) =>
      MARGIN.top + plotHeight * (1 - (value - low) / (high - low)),
  };
}

// The line through a series, broken wherever a month has no figure.
function linePath(
  series: Series,
  x: (index: number) => number,
  y: (value: number) => number,
) {
  let path = "";
  let drawing = false;

  series.forEach((value, index) => {
    if (value === undefined) {
      drawing = false;

      return;
    }

    path += `${drawing ? "L" : "M"}${x(index).toFixed(1)},${y(value).toFixed(1)}`;
    drawing = true;
  });

  return path;
}

function Axes({
  width,
  ticks,
  y,
  bottom,
  x,
  format = compactMoney,
}: {
  width: number;
  ticks: number[];
  y: (value: number) => number;
  bottom: number;
  x: (index: number) => number;
  format?: (value: number) => string;
}) {
  const labels = width >= 520 ? SHORT_MONTHS : SHORT_MONTHS.map((name) => name[0]);

  return (
    <g fontSize="11" fill={COLOR.muted}>
      {ticks.map((tick) => (
        <g key={tick}>
          <line
            x1={MARGIN.left}
            x2={width - MARGIN.right}
            y1={y(tick)}
            y2={y(tick)}
            stroke={tick === 0 ? COLOR.zero : COLOR.grid}
          />
          <text
            x={MARGIN.left - 8}
            y={y(tick)}
            textAnchor="end"
            dominantBaseline="middle"
            style={{ fontVariantNumeric: "tabular-nums" }}
          >
            {format(tick)}
          </text>
        </g>
      ))}
      {labels.map((label, index) => (
        <text key={index} x={x(index)} y={bottom + 17} textAnchor="middle">
          {label}
        </text>
      ))}
    </g>
  );
}

function Key({ kind, color }: { kind: "line" | "bar" | "tick" | "dash"; color: string }) {
  return (
    <svg width="18" height="10" aria-hidden="true" className="shrink-0">
      {kind === "bar" ? (
        <rect x="5" y="0" width="8" height="10" rx="2" fill={color} />
      ) : (
        <line
          x1="1"
          x2="17"
          y1="5"
          y2="5"
          stroke={color}
          strokeWidth={kind === "dash" ? 1.5 : 2}
          strokeDasharray={kind === "dash" ? "5 3" : undefined}
          strokeLinecap="round"
        />
      )}
    </svg>
  );
}

function Legend({ children }: { children: ReactNode }) {
  return (
    <div className="mb-2 flex flex-wrap gap-x-5 gap-y-1 text-xs text-muted">
      {children}
    </div>
  );
}

function LegendItem({
  kind,
  color,
  children,
}: {
  kind: "line" | "bar" | "tick" | "dash";
  color: string;
  children: ReactNode;
}) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <Key kind={kind} color={color} />
      {children}
    </span>
  );
}

type TooltipRow = {
  kind?: "line" | "bar" | "tick" | "dash";
  color?: string;
  label: string;
  value: string;
};

function Tooltip({
  left,
  width,
  title,
  rows,
}: {
  left: number;
  width: number;
  title: string;
  rows: TooltipRow[];
}) {
  // Sits beside the month, on whichever side has room.
  const onRight = left < width / 2;

  return (
    <div
      role="status"
      className="pointer-events-none absolute top-2 z-10 min-w-40 rounded-lg border border-line bg-panel px-3 py-2 text-xs shadow-md"
      style={
        onRight ? { left: left + 14 } : { right: width - left + 14 }
      }
    >
      <p className="font-semibold text-ink">{title}</p>
      <dl className="mt-1 space-y-0.5">
        {rows.map((row) => (
          <div key={row.label} className="flex items-center justify-between gap-4">
            <dt className="inline-flex items-center gap-1.5 text-muted">
              {row.kind && row.color ? <Key kind={row.kind} color={row.color} /> : null}
              {row.label}
            </dt>
            <dd className="font-mono font-semibold text-ink">{row.value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

// Pointer and keyboard handling shared by both charts: the pointer picks the
// nearest month, and the arrow keys step through months when the chart has
// focus.
function useActiveMonth(band: number, available: number[]) {
  const [active, setActive] = useState<number | null>(null);

  function onPointerMove(event: PointerEvent<HTMLDivElement>) {
    const bounds = event.currentTarget.getBoundingClientRect();
    const index = Math.floor((event.clientX - bounds.left - MARGIN.left) / band);

    setActive(index >= 0 && index < 12 && available.includes(index) ? index : null);
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") {
      return;
    }

    event.preventDefault();

    if (available.length === 0) {
      return;
    }

    const position = active === null ? -1 : available.indexOf(active);
    const next =
      event.key === "ArrowRight"
        ? Math.min(position + 1, available.length - 1)
        : Math.max(position === -1 ? available.length - 1 : position - 1, 0);

    setActive(available[next]);
  }

  return {
    active,
    handlers: {
      onPointerMove,
      onPointerLeave: () => setActive(null),
      onBlur: () => setActive(null),
      onKeyDown,
    },
  };
}

function monthsWithData(...series: Series[]) {
  return Array.from({ length: 12 }, (_, index) => index).filter((index) =>
    series.some((values) => values[index] !== undefined),
  );
}

type YearGapChartProps = {
  year: string;
  previousYear: string;
  // Running totals by calendar month, undefined where the year has no figure.
  current: Series;
  previous: Series;
  // The personal goal's running total by month, if a goal is set.
  goalPace?: number[];
};

// How far the year's running total is ahead of (above zero) or behind (below
// zero) the same point last year, and the same against the goal's pace.
export function YearGapChart({
  year,
  previousYear,
  current,
  previous,
  goalPace,
}: YearGapChartProps) {
  const { ref, width } = useWidth();
  const gap: Series = current.map((value, index) => {
    const then = previous[index];

    return value === undefined || then === undefined ? undefined : value - then;
  });
  const goalGap: Series | undefined = goalPace
    ? current.map((value, index) =>
        value === undefined ? undefined : value - goalPace[index],
      )
    : undefined;
  const values = [...gap, ...(goalGap ?? [])].filter(
    (value): value is number => value !== undefined,
  );
  const ticks = ticksBetween(Math.min(0, ...values), Math.max(0, ...values));
  const { band, bottom, x, y } = geometry(
    width,
    ticks[0],
    ticks[ticks.length - 1],
  );
  const { active, handlers } = useActiveMonth(
    band,
    monthsWithData(gap, goalGap ?? []),
  );
  const hasGap = gap.some((value) => value !== undefined);
  const lastIndex = gap.reduce<number>(
    (last, value, index) => (value === undefined ? last : index),
    -1,
  );
  const lastGap = lastIndex >= 0 ? (gap[lastIndex] ?? 0) : 0;
  // The wash between the line and zero, one closed shape per unbroken run.
  const washes: string[] = [];
  let run: number[] = [];

  gap.forEach((value, index) => {
    if (value !== undefined) {
      run.push(index);
    }

    if ((value === undefined || index === gap.length - 1) && run.length > 1) {
      washes.push(
        `M${x(run[0]).toFixed(1)},${y(0).toFixed(1)}${run
          .map((i) => `L${x(i).toFixed(1)},${y(gap[i] ?? 0).toFixed(1)}`)
          .join("")}L${x(run[run.length - 1]).toFixed(1)},${y(0).toFixed(1)}Z`,
      );
    }

    if (value === undefined) {
      run = [];
    }
  });

  if (values.length === 0) {
    return (
      <p className="rounded-lg bg-background px-3 py-6 text-center text-sm text-muted">
        Nothing to compare yet. This fills in once {year} has a finished month
        that {previousYear} also has, or once a goal is set.
      </p>
    );
  }

  const activeGap = active === null ? undefined : gap[active];
  const activeGoalGap = active === null ? undefined : goalGap?.[active];
  const activeCurrent = active === null ? undefined : current[active];
  const activePrevious = active === null ? undefined : previous[active];
  const labelLeft = lastIndex >= 9;

  return (
    <div>
      <Legend>
        {hasGap ? (
          <LegendItem kind="line" color={COLOR.current}>
            {year} against {previousYear}
          </LegendItem>
        ) : null}
        {goalGap ? (
          <LegendItem kind="dash" color={COLOR.muted}>
            {year} against my goal pace
          </LegendItem>
        ) : null}
      </Legend>
      <div
        ref={ref}
        className="relative w-full min-w-0 overflow-hidden rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-accent"
        tabIndex={0}
        role="group"
        aria-label={`Running total for ${year}, ahead of or behind the same point in ${previousYear}. Use the left and right arrow keys to read each month.`}
        {...handlers}
      >
        <svg
          width={width}
          height={HEIGHT}
          role="img"
          aria-hidden="true"
          className="block"
        >
          <Axes
            width={width}
            ticks={ticks}
            y={y}
            bottom={bottom}
            x={x}
            format={signedCompact}
          />
          {active !== null ? (
            <line
              x1={x(active)}
              x2={x(active)}
              y1={MARGIN.top}
              y2={bottom}
              stroke={COLOR.axis}
            />
          ) : null}
          {washes.map((wash) => (
            <path key={wash} d={wash} fill={COLOR.current} opacity="0.1" />
          ))}
          {goalGap ? (
            <path
              d={linePath(goalGap, x, y)}
              fill="none"
              stroke={COLOR.muted}
              strokeWidth="1.5"
              strokeDasharray="6 4"
            />
          ) : null}
          <path
            d={linePath(gap, x, y)}
            fill="none"
            stroke={COLOR.current}
            strokeWidth="2"
            strokeLinejoin="round"
            strokeLinecap="round"
          />
          {lastIndex >= 0 ? (
            <>
              <circle
                cx={x(lastIndex)}
                cy={y(lastGap)}
                r="4.5"
                fill={COLOR.current}
                stroke="#ffffff"
                strokeWidth="2"
              />
              {active === null ? (
                <text
                  x={x(lastIndex) + (labelLeft ? -10 : 10)}
                  y={y(lastGap) + (lastGap >= 0 ? -10 : 18)}
                  textAnchor={labelLeft ? "end" : "start"}
                  fontSize="12"
                  fontWeight="600"
                  fill={COLOR.ink}
                  stroke="#ffffff"
                  strokeWidth="3"
                  paintOrder="stroke"
                >
                  {signed(lastGap)}
                </text>
              ) : null}
            </>
          ) : null}
          {active !== null && activeGap !== undefined && active !== lastIndex ? (
            <circle
              cx={x(active)}
              cy={y(activeGap)}
              r="4.5"
              fill={COLOR.current}
              stroke="#ffffff"
              strokeWidth="2"
            />
          ) : null}
        </svg>
        {active !== null ? (
          <Tooltip
            left={x(active)}
            width={width}
            title={`Through ${MONTH_NAMES[active]}`}
            rows={[
              ...(activeGap !== undefined
                ? [
                    {
                      kind: "line" as const,
                      color: COLOR.current,
                      label: `Against ${previousYear}`,
                      value: signed(activeGap),
                    },
                  ]
                : []),
              ...(activeGoalGap !== undefined
                ? [
                    {
                      kind: "dash" as const,
                      color: COLOR.muted,
                      label: "Against goal pace",
                      value: signed(activeGoalGap),
                    },
                  ]
                : []),
              ...(activeCurrent !== undefined
                ? [{ label: `${year} total`, value: money(activeCurrent) }]
                : []),
              ...(activePrevious !== undefined
                ? [{ label: `${previousYear} total`, value: money(activePrevious) }]
                : []),
            ]}
          />
        ) : null}
      </div>
    </div>
  );
}

type MonthBarsChartProps = {
  year: string;
  previousYear: string;
  // Figures by calendar month, undefined where there is none.
  current: Series;
  previous: Series;
  // The average doctor's figure by month, where one can be shown.
  team?: Series;
  // Calendar months (0-11) whose figure is the doctor's own, not S1P's final.
  notFinal?: number[];
  // A level worth comparing every month with, e.g. last year's average month.
  reference?: { label: string; amount: number };
};

export function MonthBarsChart({
  year,
  previousYear,
  current,
  previous,
  team,
  notFinal = [],
  reference,
}: MonthBarsChartProps) {
  const { ref, width } = useWidth();
  const hasPrevious = previous.some((value) => value !== undefined);
  const ticks = ticksBetween(
    0,
    Math.max(
      1,
      ...current.map((value) => value ?? 0),
      ...previous.map((value) => value ?? 0),
      reference?.amount ?? 0,
    ),
  );
  const { band, bottom: baseline, x, y } = geometry(
    width,
    0,
    ticks[ticks.length - 1],
  );
  const { active, handlers } = useActiveMonth(
    band,
    monthsWithData(current, previous),
  );
  const barWidth = Math.min(24, Math.max(8, band * 0.55));
  const tickHalf = barWidth / 2 + 4;
  const activeCurrent = active === null ? undefined : current[active];
  const activePrevious = active === null ? undefined : previous[active];
  const activeTeam = active === null ? undefined : team?.[active];

  return (
    <div>
      <Legend>
        <LegendItem kind="bar" color={COLOR.current}>
          {year}
          {notFinal.length > 0 ? " (lighter: my own figure, not final)" : ""}
        </LegendItem>
        {hasPrevious ? (
          <LegendItem kind="tick" color={COLOR.ink}>
            Same month in {previousYear}
          </LegendItem>
        ) : null}
        {reference ? (
          <LegendItem kind="dash" color={COLOR.muted}>
            {reference.label}: {money(reference.amount)}
          </LegendItem>
        ) : null}
      </Legend>
      <div
        ref={ref}
        className="relative w-full min-w-0 overflow-hidden rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-accent"
        tabIndex={0}
        role="group"
        aria-label={`Production by month, ${year}${
          hasPrevious ? ` against the same month in ${previousYear}` : ""
        }. Use the left and right arrow keys to read each month.`}
        {...handlers}
      >
        <svg
          width={width}
          height={HEIGHT}
          role="img"
          aria-hidden="true"
          className="block"
        >
          {active !== null ? (
            <rect
              x={x(active) - band / 2}
              y={MARGIN.top}
              width={band}
              height={baseline - MARGIN.top}
              fill={COLOR.band}
            />
          ) : null}
          <Axes width={width} ticks={ticks} y={y} bottom={baseline} x={x} />
          {current.map((value, index) => {
            if (value === undefined || value <= 0) {
              return null;
            }

            const topY = y(value);
            const radius = Math.min(4, (baseline - topY) / 2);
            const left = x(index) - barWidth / 2;

            // Rounded at the data end, square on the baseline.
            return (
              <path
                key={index}
                d={`M${left},${baseline}V${topY + radius}Q${left},${topY} ${left + radius},${topY}H${left + barWidth - radius}Q${left + barWidth},${topY} ${left + barWidth},${topY + radius}V${baseline}Z`}
                fill={COLOR.current}
                opacity={notFinal.includes(index) ? 0.45 : 1}
              />
            );
          })}
          {reference ? (
            <line
              x1={MARGIN.left}
              x2={width - MARGIN.right}
              y1={y(reference.amount)}
              y2={y(reference.amount)}
              stroke={COLOR.muted}
              strokeWidth="1.5"
              strokeDasharray="6 4"
            />
          ) : null}
          {previous.map((value, index) =>
            value === undefined ? null : (
              <g key={index}>
                <line
                  x1={x(index) - tickHalf - 1}
                  x2={x(index) + tickHalf + 1}
                  y1={y(value)}
                  y2={y(value)}
                  stroke="#ffffff"
                  strokeWidth="5"
                />
                <line
                  x1={x(index) - tickHalf}
                  x2={x(index) + tickHalf}
                  y1={y(value)}
                  y2={y(value)}
                  stroke={COLOR.ink}
                  strokeWidth="2"
                  strokeLinecap="round"
                />
              </g>
            ),
          )}
        </svg>
        {active !== null ? (
          <Tooltip
            left={x(active)}
            width={width}
            title={MONTH_NAMES[active]}
            rows={[
              ...(activeCurrent !== undefined
                ? [
                    {
                      kind: "bar" as const,
                      color: COLOR.current,
                      label:
                        notFinal.includes(active) ? `${year}, not final` : year,
                      value: money(activeCurrent),
                    },
                  ]
                : []),
              ...(activePrevious !== undefined
                ? [
                    {
                      kind: "tick" as const,
                      color: COLOR.ink,
                      label: previousYear,
                      value: money(activePrevious),
                    },
                  ]
                : []),
              ...(activeCurrent !== undefined &&
              activePrevious !== undefined &&
              !notFinal.includes(active)
                ? [
                    {
                      label: "Change",
                      value: signed(activeCurrent - activePrevious),
                    },
                  ]
                : []),
              ...(activeTeam !== undefined
                ? [{ label: "Average doctor", value: money(activeTeam) }]
                : []),
            ]}
          />
        ) : null}
      </div>
    </div>
  );
}
