<template>
	<div v-if="allLabels.length > 1" class="row">
		<div class="col-12 col-md-6 col-lg-12 col-xxl-6 mb-3">
			<div ref="chartEl" class="round-chart"></div>
		</div>
		<div class="col-12 col-md-6 col-lg-12 col-xxl-6 d-flex align-items-center">
			<LegendList :legends="legends" :device-colors="deviceColors" grid @focus="toggle" />
		</div>
	</div>
</template>

<script lang="ts">
import { defineComponent, type PropType } from "vue";
import { doughnutOption } from "./echarts";
import echartsChart from "@/mixins/echartsChart";
import LegendList from "./LegendList.vue";
import formatter from "@/mixins/formatter";
import { TYPES, GROUPS, type Legend, type Session } from "./types";
import { CURRENCY, type DeviceColors } from "@/types/evcc";

export default defineComponent({
	name: "CostGroupedChart",
	components: { LegendList },
	mixins: [formatter, echartsChart],
	props: {
		sessions: { type: Array as PropType<Session[]>, default: () => [] },
		groupBy: {
			type: String as PropType<Exclude<GROUPS, GROUPS.NONE>>,
			default: GROUPS.LOADPOINT,
		},
		colorMappings: { type: Object, default: () => ({ loadpoint: {}, vehicle: {} }) },
		deviceColors: { type: Object as PropType<DeviceColors>, default: () => ({}) },
		currency: { type: String as PropType<CURRENCY>, default: CURRENCY.EUR },
		costType: { type: String as PropType<TYPES>, default: TYPES.PRICE },
	},
	data() {
		return {
			// devices the reader switched off by clicking their legend row
			hidden: [] as string[],
		};
	},
	computed: {
		// every device of the period, alphabetically: entries don't jump between periods
		allLabels(): string[] {
			return [...new Set(this.sessions.map((s) => s[this.groupBy]))].sort((a, b) =>
				a.localeCompare(b)
			);
		},
		// the cost or CO2 of a device over the sessions of the period, grams or currency
		values(): Record<string, number> {
			const out: Record<string, number> = {};
			for (const session of this.sessions) {
				const key = session[this.groupBy];
				out[key] = (out[key] || 0) + this.sessionValue(session);
			}
			return out;
		},
		// the doughnut holds what is left after the switched off devices
		chartData(): { labels: string[]; data: number[]; colors: string[] } {
			const labels = this.allLabels.filter((label) => !this.hidden.includes(label));
			const data = labels.map((label) => this.values[label] ?? 0);
			const entryColors = labels.map((label) => this.colorMappings[this.groupBy][label]);

			return { labels, data, colors: entryColors };
		},
		legends() {
			const { labels, data } = this.chartData;
			const total = data.reduce((acc, curr) => acc + curr, 0);
			// the share of what is left, the switched off devices are not part of it
			const fmtShare = (value: number) =>
				total ? this.fmtPercentage((100 / total) * value, 1) : this.fmtPercentage(0, 1);

			// drop decimals for the whole column once a value reaches four digits
			const decimals = Math.max(...Object.values(this.values)) <= 1e3;
			const fmtValue = (value: number) => this.formatValue(value, decimals);

			return this.allLabels.map((label) => {
				const index = labels.indexOf(label);
				const hidden = index < 0;
				return {
					label,
					color: this.colorMappings[this.groupBy][label],
					// a hidden device keeps its amount, a share it has none
					value: hidden
						? fmtValue(this.values[label] ?? 0)
						: [fmtValue(data[index] as number), fmtShare(data[index] as number)],
					id: label || undefined,
					focusable: true,
					focusKey: label,
					dim: hidden,
				};
			});
		},
		chartOption(): Record<string, unknown> {
			const { labels, data, colors: entryColors } = this.chartData;
			return doughnutOption(
				labels.map((name, i) => ({ name, value: data[i]!, color: entryColors[i]! })),
				this.formatValue,
				() => this.chart
			);
		},
	},
	methods: {
		// a session's share of the doughnut, in its unit
		sessionValue(session: Session): number {
			if (this.costType === TYPES.PRICE) return session.price || 0;
			if (this.costType === TYPES.CO2)
				return (session.co2PerKWh || 0) * (session.chargedEnergy || 0);
			return 0;
		},
		// a click on a device switches it out of the doughnut and back, the shares of
		// the remaining devices are recomputed against what is left
		toggle(legend: Legend): void {
			const key = legend.focusKey as string | undefined;
			if (key === undefined) return;
			if (this.hidden.includes(key)) {
				this.hidden = this.hidden.filter((h) => h !== key);
			} else if (this.chartData.labels.length > 1) {
				// the last device stays, a single arc is the whole circle already
				this.hidden = [...this.hidden, key];
			}
		},
		formatValue(value: number, decimals = true) {
			if (this.costType === TYPES.PRICE) {
				return this.fmtMoney(value, this.currency, decimals, true);
			}
			return this.fmtGrams(value);
		},
	},
});
</script>
