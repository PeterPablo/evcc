<template>
    <Card :title="$t('energy.loadpointShares')">
        <div class="row g-3">
            <div class="col-12 col-lg-6">
                <h6 class="text-muted mb-2">{{ $t("energy.loadpointEnergy") }}</h6>
                <EnergyGroupedChart :sessions="rows" group-by="loadpoint" />
            </div>
            <div class="col-12 col-lg-6">
                <h6 class="text-muted mb-2">{{ $t("energy.loadpointSolar") }}</h6>
                <SolarGroupedChart :sessions="rows" group-by="loadpoint" />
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
import { loadpointShareRows, type ShareRow } from "./loadpointSessions";

export default defineComponent({
    name: "LoadpointShares",
    components: { Card, EnergyGroupedChart, SolarGroupedChart },
    props: {
        from: { type: Date, required: true },
        to: { type: Date, required: true },
        aggregate: { type: String, default: "day" },
    },
    data() {
        return { rows: [] as ShareRow[] };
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
    },
    mounted() {
        this.update();
    },
    methods: {
        async update() {
            const params = { from: this.from.toISOString(), to: this.to.toISOString() };
            const [series, flow] = await Promise.all([
                api.get("history/energy", { params: { ...params, aggregate: this.aggregate } }),
                api.get("history/flow", { params }),
            ]);
            this.rows = loadpointShareRows(series || [], flow?.entities || []);
        },
    },
});
</script>
