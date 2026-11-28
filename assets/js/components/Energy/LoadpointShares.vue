<template>
	<Card :title="$t('energy.loadpointShares')">
		<div class="row g-3">
			<div class="col-12 col-lg-6">
				<h6 class="text-muted mb-2">{{ $t("energy.loadpointEnergy") }}</h6>
				<EnergyGroupedChart :sessions="rows" :group-by="GROUPS.LOADPOINT" />
			</div>
			<div class="col-12 col-lg-6">
				<h6 class="text-muted mb-2">{{ $t("energy.loadpointSolar") }}</h6>
				<SolarGroupedChart :sessions="rows" :group-by="GROUPS.LOADPOINT" />
			</div>
		</div>
		<p v-if="rows.length" class="text-muted small mb-0">
			{{ $t("energy.loadpointSharesHint") }}
		</p>
	</Card>
</template>

<script lang="ts">
import { defineComponent } from "vue";
import Card from "../Helper/Card.vue";
import EnergyGroupedChart from "../Sessions/EnergyGroupedChart.vue";
import SolarGroupedChart from "../Sessions/SolarGroupedChart.vue";
import api from "../../api";
import { GROUPS } from "../Sessions/types";
import { loadpointShareRows, type ShareRow } from "./loadpointSessions";

export default defineComponent({
	name: "LoadpointShares",
	components: { Card, EnergyGroupedChart, SolarGroupedChart },
	props: {
		from: { type: Date, default: undefined },
		to: { type: Date, default: undefined },
		aggregate: { type: String, default: "day" },
		period: { type: String, default: "" },
		year: { type: Number, default: undefined },
		month: { type: Number, default: undefined },
	},
	data() {
		return { rows: [] as ShareRow[], GROUPS };
	},
	watch: {
		from() {
			this.update();
		},
		to() {
			this.update();
		},
		aggregate() {
			this.update();
		},
		period() {
			this.update();
		},
		year() {
			this.update();
		},
		month() {
			this.update();
		},
	},
	mounted() {
		this.update();
	},
	methods: {
		// the range the card shows, derived from the period when no dates were handed in
		range() {
			if (this.from && this.to) return { from: this.from, to: this.to };
			const now = new Date();
			if (this.period === "month") {
				const year = this.year ?? now.getFullYear();
				const month = this.month ?? now.getMonth() + 1;
				return { from: new Date(year, month - 1, 1), to: now };
			}
			if (this.period === "year")
				return { from: new Date(this.year ?? now.getFullYear(), 0, 1), to: now };
			return { from: new Date(2020, 0, 1), to: now };
		},
		async update() {
			const { from, to } = this.range();
			const params = { from: from.toISOString(), to: to.toISOString() };
			const [energy, flow] = await Promise.all([
				api.get("history/energy", { params: { ...params, aggregate: this.aggregate } }),
				api.get("history/flow", { params }),
			]);
			this.rows = loadpointShareRows(energy.data || [], flow.data?.entities || []);
		},
	},
});
</script>
