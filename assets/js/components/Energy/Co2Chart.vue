<template>
	<div
		ref="chartEl"
		class="history-chart"
		:style="{ height: `${height}px` }"
		data-testid="co2-chart"
	></div>
</template>

<script lang="ts">
import { defineComponent, type PropType } from "vue";
import {
	axisNameStyle,
	energyGrid,
	FONT_FAMILY,
	forecastYAxis,
	hoverDot,
	lineDefaults,
	tooltipStyle,
	tooltipTable,
	xAxisLabelStyle,
} from "./echarts";
import echartsChart from "@/mixins/echartsChart";
import formatter from "@/mixins/formatter";
import colors, { setAlpha } from "@/colors";
import { PERIODS } from "../Sessions/types";
import {
	bucketIndex,
	bucketLabeller,
	bucketTimestamps,
	bucketTooltipLabeller,
	type BucketLabelFormat,
} from "./buckets";
import type { TariffSlot } from "./types";

// the grid's CO2 intensity over the period in g/kWh, the tariff the sessions,
// the forecast and the summary are valued in CO2 with: one value per bucket, a
// gap where the tariff had none
export default defineComponent({
	name: "Co2Chart",
	mixins: [formatter, echartsChart],
	props: {
		slots: { type: Array as PropType<TariffSlot[]>, default: () => [] },
		period: { type: String as PropType<PERIODS>, required: true },
		from: { type: Date, required: true },
		to: { type: Date, required: true },
		height: { type: Number, default: 200 },
	},
	data() {
		return { chartWidth: 0 };
	},
	computed: {
		bucketTimestamps(): number[] {
			return bucketTimestamps(this.from, this.to, this.period);
		},
		// one value per bucket, null where the tariff had none
		values(): (number | null)[] {
			const out: (number | null)[] = this.bucketTimestamps.map(() => null);
			for (const slot of this.slots) {
				if (slot.co2 == null) continue;
				const i = bucketIndex(new Date(slot.start).getTime(), this.from, this.period);
				if (i >= 0 && i < out.length) out[i] = slot.co2;
			}
			return out;
		},
		// what the bucket labels and the tooltip heading are formatted by
		bucketFormat(): BucketLabelFormat {
			return {
				hourShort: (d) => this.hourShort(d),
				monthShort: (d) => this.fmtMonth(d, true),
				monthNarrow: (d) => this.fmtMonthNarrow(d),
				dayMonth: (d) => this.fmtDayMonth(d),
				monthYear: (d) => this.fmtMonthYear(d),
				timeSlot: (d, durationMs) => this.fmtTimeSlot(d, durationMs),
			};
		},
		labelForTimestamp(): (t: number) => string {
			return bucketLabeller(this.period, this.chartWidth, this.bucketFormat);
		},
		tooltipDateLabel(): (t: number) => string {
			return bucketTooltipLabeller(this.period, this.bucketFormat);
		},
		chartOption(): Record<string, unknown> {
			const cats = this.bucketTimestamps;
			const color = colors.co2 || "";
			const formatLabel = this.labelForTimestamp;
			const tooltipDate = this.tooltipDateLabel;
			return {
				animation: false,
				textStyle: { fontFamily: FONT_FAMILY },
				grid: energyGrid(),
				tooltip: {
					trigger: "axis",
					axisPointer: { type: "line", lineStyle: { color: "transparent" } },
					...tooltipStyle(color),
					formatter: (params: { value: number | null; dataIndex: number }[]) => {
						const p = params[0];
						if (!p || p.value == null) return "";
						const head = tooltipDate(cats[p.dataIndex] ?? 0);
						return tooltipTable(head, [{ values: [this.fmtCo2Medium(p.value)] }]);
					},
				},
				xAxis: {
					type: "category",
					data: cats.map((t) => String(t)),
					axisLine: { show: false },
					axisTick: { show: false },
					splitLine: { show: false },
					axisLabel: {
						...xAxisLabelStyle(),
						hideOverlap: false,
						interval: 0,
						formatter: (_value: string, index: number) => formatLabel(cats[index] ?? 0),
					},
				},
				yAxis: forecastYAxis({
					position: "right",
					splitNumber: 3,
					name: this.$t("energy.co2.unit"),
					...axisNameStyle("right"),
					axisLabel: {
						color: colors.muted || "",
						hideOverlap: true,
						formatter: (v: number) => this.fmtNumber(v, 0),
					},
				}),
				series: [
					{
						id: "co2",
						name: this.$t("energy.co2.title"),
						type: "line",
						data: this.values,
						// the tariff is an hourly rate, a step stays true to the slots
						// instead of interpolating values between them
						step: this.period === PERIODS.DAY ? "end" : undefined,
						...hoverDot(color),
						lineStyle: { color, ...lineDefaults },
						areaStyle: { color: setAlpha(color, "18") },
						z: 4,
					},
				],
			};
		},
	},
	methods: {
		onChartInit() {
			this.chartWidth = this.chart?.getWidth() ?? 0;
		},
		onChartResize() {
			this.chartWidth = this.chart?.getWidth() ?? 0;
		},
	},
});
</script>
