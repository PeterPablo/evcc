<template>
	<div ref="scrollEl" class="forecast-chart-scroll scroll-overlay-fix" @scroll="onScroll">
		<div ref="chartEl" :style="{ height: '200px', width: chartWidth + 'px' }"></div>
	</div>
</template>

<script lang="ts">
import { defineComponent, type PropType } from "vue";
import {
	FONT_FAMILY,
	markPointLabel,
	tooltipStyle,
	tooltipTable,
	forecastGrid,
	forecastXAxes,
	forecastYAxis,
	clampStart,
	filterForecastSlots,
	minSlotIndex,
	maxSlotIndex,
	hoverDot,
	lineDefaults,
} from "./echarts";
import colors, { lighterColor, setAlpha } from "@/colors";
import formatter from "@/mixins/formatter";
import chartMixin from "./chartMixin";
import type { UiForecastSlot } from "@/types/evcc";

export type ValueChartType = "co2" | "temperature";

export default defineComponent({
	name: "ValueChart",
	mixins: [formatter, chartMixin],
	props: {
		type: { type: String as PropType<ValueChartType>, required: true },
		rates: { type: Array as PropType<UiForecastSlot[]>, required: true },
	},
	computed: {
		color(): string {
			return (this.type === "co2" ? colors.co2 : colors.temperature) || "";
		},
		slots(): UiForecastSlot[] {
			return filterForecastSlots(this.rates, this.startDate, this.endDate);
		},
		yMin(): number {
			// co2 is never negative, temperature may be
			if (this.type === "co2" || !this.slots.length) return 0;
			return Math.min(0, Math.floor(Math.min(...this.slots.map((s) => s.value))));
		},
		markPoints(): {
			coord: [number, number];
			value: string;
			label?: Record<string, unknown>;
		}[] {
			const slots = this.slots;
			if (!slots.length) return [];
			const minIdx = minSlotIndex(slots);
			const maxIdx = maxSlotIndex(slots);
			const points: {
				coord: [number, number];
				value: string;
				label?: Record<string, unknown>;
			}[] = [];
			if (slots[minIdx]) {
				points.push({
					coord: [clampStart(slots[minIdx]!.start, this.startDate), slots[minIdx]!.value],
					value: this.fmtShort(slots[minIdx]!.value),
					label: { position: "bottom", offset: [0, 2] },
				});
			}
			if (maxIdx !== minIdx && slots[maxIdx]) {
				points.push({
					coord: [clampStart(slots[maxIdx]!.start, this.startDate), slots[maxIdx]!.value],
					value: this.fmtShort(slots[maxIdx]!.value),
				});
			}
			return points;
		},
		// the solar card fills its curve; here the value never returns to zero, so the fill fades out downwards
		// instead of painting a block across the whole chart
		areaGradient(): Record<string, unknown> {
			const color = this.color;
			return {
				type: "linear",
				x: 0,
				y: 0,
				x2: 0,
				y2: 1,
				colorStops: [
					{ offset: 0, color: lighterColor(color) || color },
					{ offset: 0.75, color: setAlpha(color, "00") || color },
					{ offset: 1, color: setAlpha(color, "00") || color },
				],
			};
		},
		chartOption(): Record<string, unknown> {
			const color = this.color;
			// CO₂ intensity is an hourly rate like the price: a step stays true to the slots and does not
			// interpolate values between them, while a temperature is a continuous quantity and stays smooth
			const stepped = this.type === "co2";
			const slots = this.slots;
			const last = slots[slots.length - 1];
			const data = [
				...slots.map((s) => [s.start, s.value]),
				...(stepped && last ? [[last.end, last.value]] : []),
			];

			// oxlint-disable-next-line typescript/no-this-alias
			const vThis = this;
			return {
				animationDuration: 0,
				textStyle: { fontFamily: FONT_FAMILY },
				grid: forecastGrid(),
				tooltip: {
					trigger: "axis",
					axisPointer: { type: "line", snap: true, lineStyle: { color: "transparent" } },
					...tooltipStyle(color),
					formatter(params: { value: [string, number] }[]) {
						const p = params[0];
						if (!p) return "";
						const d = new Date(p.value[0]);
						const time = `${vThis.weekdayShort(d)} ${vThis.fmtHourMinute(d)}`;
						return tooltipTable(time, [{ values: [vThis.fmtLong(p.value[1])] }]);
					},
				},
				xAxis: forecastXAxes(
					this.startDate,
					this.endDate,
					this.hourShort,
					this.weekdayShort
				),
				yAxis: forecastYAxis({
					min: this.yMin,
					splitNumber: 2,
					axisLabel: {
						color: colors.muted,
						formatter: (value: number) => `${Math.round(value)}`,
					},
				}),
				series: [
					{
						type: "line",
						data,
						smooth: !stepped,
						step: stepped ? "end" : undefined,
						...hoverDot(color),
						lineStyle: { color, ...lineDefaults },
						areaStyle: stepped ? { color: this.areaGradient } : undefined,
						markPoint: markPointLabel(
							color,
							this.tooltipVisible ? [] : this.markPoints,
							this.startDate,
							this.endDate
						),
					},
				],
			};
		},
	},
	methods: {
		fmtShort(value: number): string {
			// the marker sits on a CO₂ intensity, not on an amount of CO₂ - the unit belongs next to the number
			return this.type === "co2" ? this.fmtCo2Medium(value) : this.fmtTemperature(value);
		},
		fmtLong(value: number): string {
			return this.type === "co2" ? this.fmtCo2Medium(value) : this.fmtTemperature(value);
		},
	},
});
</script>
