<template>
	<Card
		:title="active ?? only?.title ?? title"
		:label="title"
		:parent="active || only ? title : ''"
		:parent-static="!!only"
		edge-to-edge
		class="box-pull-out mb-4"
		data-anchor
		@parent="focused = null"
	>
		<template v-if="$slots['icon']" #icon><slot name="icon" /></template>
		<template v-if="!isBattery && shown.length === 1" #dot>
			<DeviceColorDot
				:title="shown[0]?.title"
				:color="leadColor"
				:explicit="deviceColors[shown[0]?.title ?? ''] || ''"
			/>
		</template>
		<template #actions>
			<EntityChartToggle :chart="shownChart" :grouped="grouped" @update:chart="setChart" />
		</template>
		<template #stats>
			<StatRow :stats="stats" inline :selected="selectedStat" @select="selectStat" />
		</template>
		<template #ring>
			<SourcesButton :rows="sources" @click="showSources" />
		</template>
		<EntityTreemap v-if="wantsTreemap" :tiles="tiles" :metric="chartMetric" @select="focus" />
		<PatternChart
			v-else-if="pattern"
			:series="pattern"
			:value-label="patternLabel"
			:metric="chartMetric"
			:color="leadColor"
			:from="from"
			:to="to"
			:period="period"
			:height="200"
		/>
		<!-- the pattern's data is on its way: hold the place, bars would flash -->
		<div v-else-if="wantsPattern" class="pattern-pending"></div>
		<GroupChart
			v-else
			:group="group"
			:color="leadColor"
			:series="series"
			:metric="chartMetric"
			:focused-entity="focusedIndex"
			:soc-temp="shown.length === 1"
			:upper-label="upperLabel"
			:lower-label="lowerLabel"
			:period="period"
			:from="from"
			:to="to"
			:height="200"
			@slot="$emit('drill', $event)"
			:on-entity="pickEntity"
		/>
		<!-- a single entity is the header, a legend would repeat it -->
		<LegendList
			v-if="!only"
			class="mt-4"
			:legends="legends"
			:device-colors="deviceColors"
			columns
			@focus="toggle"
		/>
	</Card>
</template>

<script lang="ts">
import { defineComponent, type PropType } from "vue";
import Card from "../Helper/Card.vue";
import StatRow from "./StatRow.vue";
import SourcesButton from "./SourcesButton.vue";
import GroupChart, { type HistorySeries } from "./GroupChart.vue";
import PatternChart from "./PatternChart.vue";
import EntityTreemap from "./EntityTreemap.vue";
import LegendList from "../Sessions/LegendList.vue";
import type { Legend } from "../Sessions/types";
import EntityChartToggle from "./EntityChartToggle.vue";
import DeviceColorDot from "../Helper/DeviceColorDot.vue";
import formatter from "@/mixins/formatter";
import { CURRENCY, type DeviceColors } from "@/types/evcc";
import { PERIODS } from "../Sessions/types";
import {
	ENTITY_CHART,
	GROUP_CHART,
	METRICS,
	type EntityFlows,
	type FlowSource,
	type StatItem,
	type TreemapTile,
} from "./types";
import {
	entityFlows,
	mergeSources,
	sinkPrice,
	sourceBreakdown,
	sumEnergy,
	sumSeries,
	type SourceRow,
} from "./mix";

// the entities of one group (chargers, heaters, batteries) in one card: stacked bars
// with the sums in the header. A legend row focuses its entity, chart and numbers
// then show it alone. A single entity is the group, there is nothing to focus.
// Several entities with a color each show their shares instead of a pattern
export default defineComponent({
	name: "EntityGroup",
	components: {
		Card,
		StatRow,
		SourcesButton,
		GroupChart,
		PatternChart,
		EntityTreemap,
		LegendList,
		EntityChartToggle,
		DeviceColorDot,
	},
	mixins: [formatter],
	props: {
		title: { type: String, required: true },
		group: { type: String as PropType<"loadpoint" | "battery">, required: true },
		entities: { type: Array as PropType<HistorySeries[]>, default: () => [] },
		colors: { type: Object as PropType<Record<string, string>>, default: () => ({}) },
		deviceColors: { type: Object as PropType<DeviceColors>, default: () => ({}) },
		// what reached each entity over the period, priced per slot
		flows: { type: Array as PropType<EntityFlows[]>, default: () => [] },
		// sources the site has, others never show up in the breakdown
		flowSources: { type: Array as PropType<FlowSource[]>, default: () => [] },
		// finer buckets of the entities for the pattern chart
		daily: { type: Array as PropType<HistorySeries[]>, default: () => [] },
		// CO₂ of the entities, kg per bucket: the energy that is neither own PV nor
		// stored PV, valued at the grid intensity of the bucket
		co2: { type: Array as PropType<HistorySeries[]>, default: () => [] },
		// the same in finer buckets for the pattern chart
		co2Daily: { type: Array as PropType<HistorySeries[]>, default: () => [] },
		// the measure the card's chart, tiles and legends show
		metric: { type: String as PropType<METRICS>, default: METRICS.ENERGY },
		period: { type: String as PropType<PERIODS>, required: true },
		from: { type: Date, required: true },
		to: { type: Date, required: true },
		currency: { type: String as PropType<CURRENCY>, default: CURRENCY.EUR },
		chart: { type: String as PropType<ENTITY_CHART>, default: ENTITY_CHART.BARS },
		groupChart: { type: String as PropType<GROUP_CHART>, default: GROUP_CHART.BARS },
		// what the pattern of a battery shows, it has one value per cell
		direction: { type: String as PropType<"charged" | "discharged">, default: "charged" },
	},
	emits: [
		"update:chart",
		"update:group-chart",
		"update:direction",
		"update:metric",
		"drill",
		"sources",
		"sources-change",
	],
	data() {
		return { focused: null as string | null };
	},
	computed: {
		isBattery(): boolean {
			return this.group === "battery";
		},
		// kept across periods, applies only while the entity is one of several
		active(): string | null {
			const known = this.entities.some((s) => s.title === this.focused);
			return this.entities.length > 1 && known ? this.focused : null;
		},
		// the group's one entity, named in the title behind the group as a crumb
		only(): HistorySeries | undefined {
			return this.entities.length === 1 ? this.entities[0] : undefined;
		},
		shown(): HistorySeries[] {
			return this.active
				? this.entities.filter((s) => s.title === this.active)
				: this.entities;
		},
		// the entities' CO₂, aligned with their energy series
		co2Series(): HistorySeries[] {
			return this.entities.map((s) => {
				const co2 = this.co2.find((c) => c.title === s.title);
				return {
					title: s.title,
					group: s.group,
					isTemp: s.isTemp,
					data: co2?.data ?? [],
				};
			});
		},
		// the CO₂ series of the shown entities the period has a value for
		shownCo2(): HistorySeries[] {
			const titles = this.shown.map((s) => s.title);
			return this.co2Series.filter((s) => titles.includes(s.title) && s.data.length > 0);
		},
		// the period carries a CO₂ intensity: the card can show the measure
		hasCo2(): boolean {
			return this.shownCo2.length > 0;
		},
		// charted only while the period has an intensity, the energy stands in otherwise
		chartedCo2(): boolean {
			return this.metric === METRICS.CO2 && this.hasCo2;
		},
		chartMetric(): METRICS {
			return this.chartedCo2 ? METRICS.CO2 : METRICS.ENERGY;
		},
		series(): HistorySeries[] {
			const list = this.chartedCo2 ? this.co2Series : this.entities;
			return list.map((s, i) => ({
				...s,
				color: this.colors[s.title] || "",
				paletteIndex: i,
			}));
		},
		focusedIndex(): number | null {
			return this.active ? this.entities.findIndex((s) => s.title === this.active) : null;
		},
		leadColor(): string {
			return this.colors[this.shown[0]?.title ?? ""] || "";
		},
		// batteries share a hue, their sum reads as one pattern
		grouped(): boolean {
			return !this.isBattery && this.shown.length > 1;
		},
		shownChart(): ENTITY_CHART | GROUP_CHART {
			return this.grouped ? this.groupChart : this.chart;
		},
		wantsTreemap(): boolean {
			return this.grouped && this.groupChart === GROUP_CHART.TREEMAP;
		},
		// bars or the pattern of what is shown
		wantsPattern(): boolean {
			return !this.grouped && this.chart === ENTITY_CHART.PATTERN;
		},
		// a single entity is the group, a click on its bars picks nothing
		pickEntity(): ((s: HistorySeries) => void) | undefined {
			return this.only ? undefined : this.focusSeries;
		},
		tiles(): TreemapTile[] {
			const list = this.chartedCo2 ? this.co2Series : this.entities;
			return list.map((s) => ({
				key: s.title,
				name: s.title,
				value: sumEnergy(s),
				color: this.colors[s.title] || "",
			}));
		},
		upperLabel(): string {
			return this.isBattery ? this.$t("energy.battery.charge") : "";
		},
		lowerLabel(): string {
			return this.isBattery ? this.$t("energy.battery.discharge") : "";
		},
		patternLabel(): string | undefined {
			return this.isBattery ? this.$t(`energy.battery.${this.direction}`) : undefined;
		},
		// the stat the header marks as the chosen measure, a battery picks its direction
		selectedStat(): string | undefined {
			if (this.isBattery) return this.wantsPattern ? this.direction : undefined;
			// only a period with an intensity offers the choice
			return this.hasCo2 ? this.metric : undefined;
		},
		pattern(): HistorySeries | null {
			if (!this.wantsPattern) return null;
			const titles = this.shown.map((s) => s.title);
			const source = this.chartedCo2 ? this.co2Daily : this.daily;
			const list = source.filter((s) => titles.includes(s.title) && s.data.length > 0);
			if (!list.length) return null;
			const data = sumSeries(list);
			const discharged = this.isBattery && this.direction === "discharged";
			return {
				title: this.title,
				group: this.group,
				isTemp: this.shown[0]?.isTemp,
				data: discharged
					? data.map((slot) => ({ ...slot, energy: slot.returnEnergy }))
					: data,
			};
		},
		energy(): number {
			return this.shown.reduce((acc, s) => acc + sumEnergy(s), 0);
		},
		// each entity at its own average price, undefined without priced slots
		cost(): number | undefined {
			const costs = this.shown
				.map((s) => this.entityCost(s))
				.filter((c): c is number => c !== undefined);
			return costs.length ? costs.reduce((acc, c) => acc + c, 0) : undefined;
		},
		// the shown entities' CO₂, and the kWh of the buckets it was valued in
		co2Total(): { kg: number; energy: number } | null {
			const list = this.shownCo2;
			if (!list.length) return null;
			return {
				kg: list.reduce((acc, s) => acc + sumEnergy(s), 0),
				energy: list.reduce((acc, s) => acc + this.coveredEnergy(s), 0),
			};
		},
		sources(): SourceRow[] {
			if (this.isBattery) return [];
			return mergeSources(
				this.shown.map((s) =>
					sourceBreakdown(
						entityFlows(this.flows, "loadpoint", s.title),
						"loadpoint",
						sumEnergy(s),
						this.flowSources
					)
				)
			);
		},
		stats(): StatItem[] {
			const kWh = (v: number) => this.fmtKWh(v);
			if (this.isBattery) {
				const discharged = this.shown.reduce(
					(acc, s) => acc + sumEnergy(s, "returnEnergy"),
					0
				);
				return [
					{
						key: "charged",
						label: this.$t("energy.battery.charged"),
						number: this.energy,
						format: kWh,
					},
					{
						key: "discharged",
						label: this.$t("energy.battery.discharged"),
						number: discharged,
						format: kWh,
					},
				];
			}
			// the measures the header names, in the order energy, CO₂, cost: what the card
			// charts is picked by the labels rather than by the group's direction
			const list: StatItem[] = [
				{
					key: "energy",
					label: this.$t("sessions.type.solar"),
					number: this.energy,
					format: kWh,
				},
			];
			const co2 = this.co2Total;
			if (co2) {
				list.push({
					key: "co2",
					label: this.$t("sessions.type.co2"),
					number: co2.kg,
					format: (v: number) => this.fmtGrams(v * 1000),
					sub: co2.energy ? `ø ${this.fmtCo2Medium((co2.kg * 1000) / co2.energy)}` : "",
					tooltip: this.$t("energy.co2.deviceTooltip"),
				});
			} else {
				// no intensity in this period: the place stays and names the gap
				list.push({
					key: "co2",
					label: this.$t("sessions.type.co2"),
					empty: this.$t("energy.stat.noCo2"),
					selectable: false,
				});
			}
			if (this.cost !== undefined) {
				list.push({
					key: "cost",
					label: this.$t("energy.consumers.cost"),
					number: this.cost,
					format: (v: number) => this.fmtMoneyWithSymbol(v, this.currency),
					sub: this.energy
						? `ø ${this.fmtPricePerKWh(this.cost / this.energy, this.currency)}`
						: "",
					// the measure is picked by the energy and the CO₂, not by the cost
					selectable: false,
				});
			}
			return list;
		},
		legends(): Legend[] {
			const list = this.chartedCo2 ? this.co2Series : this.entities;
			return list.map((s) => {
				const values = this.chartedCo2 ? this.co2Legend(s) : this.energyLegend(s);
				return {
					label: s.title,
					color: this.colors[s.title] || "",
					value: values.length > 1 ? values : values[0],
					// batteries keep their palette color
					id: this.isBattery ? undefined : s.title,
					focusable: true,
					focusKey: s.title,
					dim: !!this.active && this.active !== s.title,
				};
			});
		},
	},
	watch: {
		// an open breakdown follows the period
		sources: {
			handler() {
				this.$emit("sources-change", this.sourcesDetail());
			},
			immediate: true,
		},
	},
	methods: {
		entityCost(s: HistorySeries): number | undefined {
			if (this.isBattery) return undefined;
			const price = sinkPrice(entityFlows(this.flows, "loadpoint", s.title), "loadpoint");
			return price === undefined ? undefined : sumEnergy(s) * price;
		},
		// the entity's kWh in the buckets that carry a CO₂ intensity
		coveredEnergy(co2: HistorySeries): number {
			const energy = this.entities.find((s) => s.title === co2.title);
			if (!energy) return 0;
			const byStart = new Map(
				energy.data.map((slot) => [new Date(slot.start).getTime(), slot.energy])
			);
			return co2.data.reduce(
				(acc, slot) => acc + (byStart.get(new Date(slot.start).getTime()) ?? 0),
				0
			);
		},
		// a legend's values: the energy and what it cost, or the CO₂ and its intensity
		energyLegend(s: HistorySeries): string[] {
			const cost = this.entityCost(s);
			const second = this.isBattery
				? this.fmtKWh(sumEnergy(s, "returnEnergy"))
				: cost === undefined
					? undefined
					: this.fmtMoneyWithSymbol(cost, this.currency);
			return second ? [this.fmtKWh(sumEnergy(s)), second] : [this.fmtKWh(sumEnergy(s))];
		},
		co2Legend(s: HistorySeries): string[] {
			const kg = sumEnergy(s);
			const energy = this.coveredEnergy(s);
			const values = [this.fmtGrams(kg * 1000)];
			if (energy) values.push(`ø ${this.fmtCo2Medium((kg * 1000) / energy)}`);
			return values;
		},
		// the header's stats pick the measure, a battery's pattern its direction
		selectStat(key: string) {
			if (this.isBattery) {
				this.$emit("update:direction", key);
				return;
			}
			if (key === METRICS.ENERGY || key === METRICS.CO2) this.$emit("update:metric", key);
		},
		setChart(chart: ENTITY_CHART | GROUP_CHART) {
			this.$emit(this.grouped ? "update:group-chart" : "update:chart", chart);
		},
		// a second click on the focused entity shows the group again
		toggle(legend: Legend) {
			this.focus(legend.focusKey as string);
		},
		focusSeries(s: HistorySeries) {
			this.focus(s.title);
		},
		focus(key: string) {
			this.focused = this.active === key ? null : key;
		},
		sourcesDetail() {
			// one entity under its own name, several under the group's
			const [only, ...more] = this.shown;
			const title = only && !more.length ? only.title : this.title;
			return { owner: this.title, title, rows: this.sources };
		},
		showSources() {
			this.$emit("sources", this.sourcesDetail());
		},
	},
});
</script>

<style scoped>
/* as high as the charts */
.pattern-pending {
	height: 200px;
}
</style>
