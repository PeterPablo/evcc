/** A row in the shape the grouped session charts read. */
export interface ShareRow {
    loadpoint: string;
    vehicle: string;
    chargedEnergy: number;
    solarPercentage: number;
}

interface EnergySeries {
    group: string;
    title: string;
    data: { energy?: number }[];
}

interface FlowEntity {
    group: string;
    title: string;
    flows: { from: string; energy: number }[];
}

/**
 * Turn the time based energy and flow series into rows the session charts can draw.
 *
 * @param series (EnergySeries[]) - the history/energy result; only group "loadpoint" is used.
 * @param entities (FlowEntity[]) - the history/flow result; carries the source split per load point.
 * @return (ShareRow[]) - one row per load point with its period energy in kWh and solar share in percent.
 * @note The share is taken over the energy the flows attribute, which is smaller than a device's own
 *     consumption (measured 68 to 89 percent). A load point without an attributed source gets 0.
 */
export function loadpointShareRows(series: EnergySeries[], entities: FlowEntity[]): ShareRow[] {
    const flows = new Map<string, { attributed: number; solar: number }>();
    for (const entity of entities.filter((e) => e.group === "loadpoint")) {
        const attributed = entity.flows.reduce((sum, f) => sum + f.energy, 0);
        const solar = entity.flows.filter((f) => f.from === "pv").reduce((sum, f) => sum + f.energy, 0);
        flows.set(entity.title, { attributed, solar });
    }

    return series
        .filter((s) => s.group === "loadpoint")
        .map((s) => {
            const energy = s.data.reduce((sum, d) => sum + (d.energy || 0), 0) * 1000;
            const split = flows.get(s.title);
            const share = split && split.attributed > 0 ? (split.solar / split.attributed) * 100 : 0;
            return {
                loadpoint: s.title,
                vehicle: s.title,
                chargedEnergy: energy,
                solarPercentage: Math.round(share * 10) / 10,
            };
        })
        .filter((row) => row.chargedEnergy > 0);
}
