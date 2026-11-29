import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { buildGlyphs } from "@iosevka/font-glyphs";
import * as Geometry from "@iosevka/geometry";

import { getParametersT } from "../../font/src/param/index.mjs";

const paramsDir = fileURLToPath(new URL("../../../params", import.meta.url));

function intersections(edges, y) {
	return edges
		.filter(([a, b]) => (a.y <= y && y < b.y) || (b.y <= y && y < a.y))
		.map(([a, b]) => a.x + (b.x - a.x) * (y - a.y) / (b.y - a.y))
		.sort((a, b) => a - b);
}

function assertUnimodal(values, label) {
	for (let i = 1; i < values.length - 1; i++) {
		const before = Math.max(...values.slice(0, i));
		const after = Math.max(...values.slice(i + 1));
		assert.ok(values[i] + 0.25 >= Math.min(before, after), `${label}: counter notch at ${i}`);
	}
}

test("diamond zero and small-cap D counters do not pinch at the midpoint", async () => {
	await Geometry.Init();
	const make = await getParametersT({ paramsDir });
	for (const slope of ["upright", "italic"]) for (const width of [400, 500, 600]) for (const weight of [120, 400, 900, 1000]) {
		const para = make({
			shape: { serifs: "sans", spacing: "normal", weight, width, slope, slopeAngle: slope === "italic" ? 9.4 : 0 },
			menu: { family: "Diamond counter test", version: "34.9.0", width: 5, slope, weight },
			featureControl: { noCvSs: true, noLigation: true },
			variants: { design: { "capital-d": "diamond-serifless" } },
		});
		const { glyphStore: store } = buildGlyphs(para, {
			blockIsNeeded: id => ["Digits-Zero", "Digits-Shared", "Letter-Latin-Upper-D", "Mark-Overlay"].includes(id),
			glyphIsNeeded: () => true,
		});
		for (const name of ["zero.onum.diamondUnslashed", "smcpD", "smcpEth"]) {
			const g = store.queryByNameEnsured(name);
			const arcs = new Geometry.SimplifyGeometry(g.geometry, g.gizmo, true).toBezArcs();
			const edges = arcs.flatMap(c => c.flatMap(a => Array.from({ length: 64 }, (_, i) =>
				[g.gizmo.unapply(a.eval(i / 64)), g.gizmo.unapply(a.eval((i + 1) / 64))])));
			const ys = edges.flatMap(edge => edge.map(p => p.y));
			const bottom = Math.min(...ys);
			const height = Math.max(...ys) - bottom;
			const samples = Array.from({ length: 61 }, (_, i) =>
				intersections(edges, bottom + (0.35 + i * 0.005) * height));
			const label = `${slope} ${width} ${weight} ${name}`;
			assert.ok(samples.every(xs => xs.length === 4), `${label}: closed counter`);
			assert.ok(samples.every(xs => xs[2] > xs[1]), `${label}: empty counter`);
			assertUnimodal(samples.map(xs => xs[2]), `${label}: right`);
			if (name.startsWith("zero")) {
				assertUnimodal(samples.map(xs => -xs[1]), `${label}: left`);
			}
		}
	}
});
