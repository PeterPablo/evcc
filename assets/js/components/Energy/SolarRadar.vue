<template>
	<div class="solar-radar">
		<svg
			:viewBox="`0 0 ${SIZE} ${SIZE}`"
			role="img"
			:aria-label="label"
			@mouseleave="active = -1"
		>
			<g class="guides">
				<circle
					v-for="ring in rings"
					:key="ring"
					:cx="CENTER"
					:cy="CENTER"
					:r="RADIUS * ring"
				/>
				<line
					v-for="(s, i) in spokes"
					:key="i"
					:x1="CENTER"
					:y1="CENTER"
					:x2="s.x"
					:y2="s.y"
				/>
			</g>
			<polygon v-for="run in runs" :key="run.key" class="area" :points="run.points" />
			<line
				v-for="(e, i) in edges"
				:key="i"
				class="edge"
				:x1="e.x1"
				:y1="e.y1"
				:x2="e.x2"
				:y2="e.y2"
				:stroke-width="e.width"
			/>
			<circle
				v-for="dot in dots"
				:key="dot.index"
				class="dot"
				:cx="dot.x"
				:cy="dot.y"
				:r="dot.index === active ? 4.5 : 2.5"
			/>
			<text
				v-for="l in labels"
				:key="l.index"
				:x="l.x"
				:y="l.y"
				:text-anchor="l.anchor"
				dominant-baseline="middle"
			>
				{{ l.text }}
			</text>
			<!-- a wide invisible line per bucket makes its spoke hoverable -->
			<line
				v-for="hit in hits"
				:key="hit.index"
				class="hit"
				:x1="CENTER"
				:y1="CENTER"
				:x2="hit.x"
				:y2="hit.y"
				@mouseenter="active = hit.index"
			/>
		</svg>
		<div class="caption">
			{{ caption }}
		</div>
	</div>
</template>

<script lang="ts">
import { defineComponent, type PropType } from "vue";
import formatter from "@/mixins/formatter";
import type { SolarRadarPoint } from "./types";

const SIZE = 320;
const CENTER = SIZE / 2;
const RADIUS = 104; // the 100 percent ring
const LABEL_RADIUS = RADIUS + 20;
const MIN_EDGE = 1.2; // stroke width of an edge at weight zero
const MAX_EDGE = 7; // stroke width of the heaviest bucket

// the solar share of every bucket of a period as a spider: the radius is the
// share, the line width how much of the period's energy the bucket carried, so a
// wide edge is a high share that also mattered
export default defineComponent({
	name: "SolarRadar",
	mixins: [formatter],
	props: {
		points: { type: Array as PropType<SolarRadarPoint[]>, default: () => [] },
		label: { type: String, default: "" },
	},
	data() {
		return { SIZE, CENTER, RADIUS, active: -1 };
	},
	computed: {
		rings(): number[] {
			return [0.25, 0.5, 0.75, 1];
		},
		// the outer end of every spoke
		spokes(): { x: number; y: number }[] {
			return this.points.map((_, i) => this.position(i, RADIUS));
		},
		// the bucket's point: its share as the distance from the centre, none without energy
		vertices(): ({ x: number; y: number } | null)[] {
			return this.points.map((p, i) =>
				p.share == null ? null : this.position(i, (RADIUS * p.share) / 100)
			);
		},
		maxWeight(): number {
			return Math.max(0, ...this.points.map((p) => p.weight));
		},
		// the polygon lines between neighbouring buckets, each as wide as the
		// energy share of the bucket it starts at
		edges(): { x1: number; y1: number; x2: number; y2: number; width: number }[] {
			const n = this.points.length;
			const out: { x1: number; y1: number; x2: number; y2: number; width: number }[] = [];
			for (let i = 0; i < n; i++) {
				const a = this.vertices[i];
				const b = this.vertices[(i + 1) % n];
				if (!a || !b) continue;
				const weight = this.points[i]?.weight ?? 0;
				const ratio = this.maxWeight ? weight / this.maxWeight : 0;
				out.push({
					x1: a.x,
					y1: a.y,
					x2: b.x,
					y2: b.y,
					width: MIN_EDGE + (MAX_EDGE - MIN_EDGE) * ratio,
				});
			}
			return out;
		},
		// contiguous runs of buckets with data, the ring wrapping around
		runs(): { key: string; points: string }[] {
			const n = this.points.length;
			const vertices = this.vertices;
			if (!n || !vertices.some((v) => v)) return [];
			const text = (v: { x: number; y: number }) => `${v.x.toFixed(1)},${v.y.toFixed(1)}`;
			// the whole ring is one polygon
			if (vertices.every((v) => v)) {
				return [
					{
						key: "all",
						points: vertices.map((v) => text(v as { x: number; y: number })).join(" "),
					},
				];
			}
			const start = Math.max(
				0,
				this.points.findIndex((_, i) => !!vertices[i] && !vertices[(i - 1 + n) % n])
			);
			const out: { key: string; points: string }[] = [];
			let current: string[] = [];
			for (let k = 0; k < n; k++) {
				const v = vertices[(start + k) % n];
				if (v) {
					current.push(text(v));
				} else if (current.length) {
					out.push({ key: `run-${out.length}`, points: current.join(" ") });
					current = [];
				}
			}
			if (current.length) out.push({ key: `run-${out.length}`, points: current.join(" ") });
			// a single bucket has no area, its dot is the mark
			return out.filter((run) => run.points.includes(" "));
		},
		dots(): { index: number; x: number; y: number }[] {
			return this.vertices.flatMap((v, index) => (v ? [{ index, ...v }] : []));
		},
		labels(): { index: number; text: string; x: number; y: number; anchor: string }[] {
			const n = this.points.length;
			// thin out on a long ring: at most 16 labels around it
			const every = Math.max(1, Math.ceil(n / 16));
			return this.points.flatMap((p, index) => {
				if (index % every !== 0) return [];
				const pos = this.position(index, LABEL_RADIUS);
				const cos = Math.cos(this.angle(index));
				const anchor = Math.abs(cos) < 0.25 ? "middle" : cos > 0 ? "start" : "end";
				return [{ index, text: p.label, x: pos.x, y: pos.y, anchor }];
			});
		},
		// the hover target of every bucket that has data
		hits(): { index: number; x: number; y: number }[] {
			return this.vertices.flatMap((v, index) => (v ? [{ index, ...v }] : []));
		},
		activePoint(): SolarRadarPoint | null {
			return this.points[this.active] ?? null;
		},
		caption(): string {
			const p = this.activePoint;
			if (!p || p.share == null) return "";
			return this.$t("energy.solarShare.caption", {
				label: p.title,
				share: this.fmtPercentage(p.share, 0),
				energy: this.fmtKWh(p.energy),
				weight: this.fmtPercentage(p.weight, 0),
			});
		},
	},
	methods: {
		// the angle of a spoke, the first bucket at the top, clockwise
		angle(index: number): number {
			const n = this.points.length || 1;
			return -Math.PI / 2 + (2 * Math.PI * index) / n;
		},
		position(index: number, radius: number): { x: number; y: number } {
			const a = this.angle(index);
			return { x: CENTER + radius * Math.cos(a), y: CENTER + radius * Math.sin(a) };
		},
	},
});
</script>

<style scoped>
.solar-radar {
	max-width: 420px;
	margin-inline: auto;
}
svg {
	display: block;
	width: 100%;
	height: auto;
}
.guides circle,
.guides line {
	fill: none;
	stroke: var(--bs-border-color-translucent);
	stroke-width: 1;
}
.area {
	fill: var(--evcc-self);
	fill-opacity: 0.16;
	stroke: none;
}
.edge {
	stroke: var(--evcc-self);
	stroke-linecap: round;
	fill: none;
}
.dot {
	fill: var(--evcc-self);
}
text {
	fill: var(--bs-gray-medium);
	font-size: 10px;
}
.hit {
	stroke: transparent;
	stroke-width: 18;
	pointer-events: stroke;
	cursor: pointer;
}
.caption {
	min-height: 1.5em;
	text-align: center;
}
</style>
