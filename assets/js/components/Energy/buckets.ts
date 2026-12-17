import { PERIODS } from "../Sessions/types";
import { SLOT_MS, dateParts, fromParts } from "@/utils/time";
import { labelStep, DAY_STEPS, MONTH_STEPS } from "@/utils/labelStep";
import { is12hFormat } from "@/units";

// the buckets a period is plotted in, shared by the energy charts: 15 minute
// slots on a day, days for a month, months for a year. Months and days are wall
// clock steps; a day counts elapsed 15 minute slots, so a daylight saving change
// adds or drops an hour instead of merging two slots
export function bucketTimestamps(from: Date, to: Date, period: PERIODS): number[] {
  const next = (t: Date) => {
    if (period === PERIODS.DAY) return new Date(t.getTime() + SLOT_MS);
    const { year, month, day } = dateParts(t);
    if (period === PERIODS.YEAR) return fromParts(year, month + 1, 1);
    return fromParts(year, month, day + 1);
  };
  const out: number[] = [];
  const end = to.getTime();
  for (let cursor = from; cursor.getTime() < end; cursor = next(cursor)) {
    out.push(cursor.getTime());
  }
  return out;
}

// the bucket a timestamp falls in: on a day its slot from midnight, so the index
// survives the repeating wall clock times of a daylight saving change
export function bucketIndex(ts: number, from: Date, period: PERIODS): number {
  if (period === PERIODS.DAY) {
    return Math.floor((ts - from.getTime()) / SLOT_MS);
  }
  const { month, day } = dateParts(ts);
  return period === PERIODS.YEAR ? month : day - 1;
}

// the formatter functions the bucket labels need, from the component's mixin
export interface BucketLabelFormat {
  hourShort: (d: Date) => string;
  monthShort: (d: Date) => string;
  monthNarrow: (d: Date) => string;
  dayMonth: (d: Date) => string;
  monthYear: (d: Date) => string;
  timeSlot: (d: Date, durationMs: number) => string;
}

// x axis labels of the period's buckets, empty where the step skips a label
export function bucketLabeller(
  period: PERIODS,
  chartWidth: number,
  fmt: BucketLabelFormat
): (t: number) => string {
  if (period === PERIODS.DAY) {
    // wider "4 PM" labels need more room
    const step = labelStep(24, chartWidth, DAY_STEPS, is12hFormat() ? 56 : 40);
    return (t: number) => {
      const { hour, minute } = dateParts(t);
      // Skip 00:00 so the chart can align with the section title on the left.
      if (minute !== 0 || hour === 0 || hour % step !== 0) return "";
      return fmt.hourShort(new Date(t));
    };
  }
  if (period === PERIODS.MONTH) {
    const step = labelStep(31, chartWidth, MONTH_STEPS);
    return (t: number) => {
      const { day } = dateParts(t);
      return (day - 1) % step === 0 ? `${day}` : "";
    };
  }
  // YEAR: single letters when twelve short month names would touch
  return chartWidth < 640
    ? (t: number) => fmt.monthNarrow(new Date(t))
    : (t: number) => fmt.monthShort(new Date(t));
}

// the bucket as the tooltip's heading
export function bucketTooltipLabeller(
  period: PERIODS,
  fmt: BucketLabelFormat
): (t: number) => string {
  if (period === PERIODS.DAY) {
    return (t: number) => fmt.timeSlot(new Date(t), SLOT_MS);
  }
  if (period === PERIODS.MONTH) {
    return (t: number) => fmt.dayMonth(new Date(t));
  }
  return (t: number) => fmt.monthYear(new Date(t));
}
