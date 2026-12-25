import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { buildGlyphs } from "@iosevka/font-glyphs";
import { calculateMetrics } from "@iosevka/font-glyphs/aesthetics";
import * as Geometry from "@iosevka/geometry";
import { getParametersT } from "../src/param/index.mjs";

await Geometry.Init();
const make = await getParametersT({
	paramsDir: fileURLToPath(new URL("../../../params", import.meta.url)),
});

function contourInfo(contour, gizmo) {
	const points = contour.flatMap((arc) =>
		Array.from({ length: 32 }, (_, i) => gizmo.unapply(arc.eval(i / 32))),
	);
	let area = 0;
	for (let i = 0; i < points.length; i++) {
		const p = points[i];
		const q = points[(i + 1) % points.length];
		area += p.x * q.y - q.x * p.y;
	}
	return {
		points,
		area,
		minX: Math.min(...points.map((p) => p.x)),
		minY: Math.min(...points.map((p) => p.y)),
		maxY: Math.max(...points.map((p) => p.y)),
	};
}

for (const [slope, y] of [
	["upright", "straight-touching-bilateral-motion-serifed"],
	["italic", "cursive-flat-hump-diagonal-cut-bilateral-motion-serifed"],
]) {
	for (const weight of [800, 930]) {
		test(`turned y belt fits a short descender at ${weight} ${slope}`, () => {
			const para = make({
				shape: {
					serifs: "sans",
					slope,
					slopeAngle: slope === "italic" ? 10 : 0,
					spacing: "term",
					weight,
					width: 580,
				},
				menu: { family: "Test", version: "34.9.0", width: 5, slope, weight },
				variants: { design: { y } },
				metricOverride: { xHeight: 500, descender: -180 },
				featureControl: { noCvSs: true, noLigation: true },
			});
			const { glyphStore } = buildGlyphs(para, {
				blockIsNeeded: (id) => id === "Letter-Latin-Lower-Y",
				glyphIsNeeded: (id) => /^(?:y|yBelt|turnyBelt)(?:[/.]|$)/.test(id),
			});
			const glyph = glyphStore.queryByUnicodeEnsured(0x1df06);
			const xh = calculateMetrics(para).XH;
			const contours = new Geometry.SimplifyGeometry(glyph.geometry, glyph.gizmo, true)
				.toBezArcs().map((contour) => contourInfo(contour, glyph.gizmo));
			const outer = contours.reduce((a, b) => Math.abs(a.area) > Math.abs(b.area) ? a : b);
			const hole = contours.find((c) =>
				c.area * outer.area < 0 && c.minY > xh && c.maxY > c.minY + 1,
			);
			assert.ok(hole, "belt counter must remain open");
			const beltEdge = outer.points.filter((p) => p.x < hole.minX && p.y > xh);
			assert.ok(beltEdge.length, "belt curve must remain visible");
			assert.ok(
				Math.max(...beltEdge.map((p) => p.y)) < xh + 180 - 5,
				"belt curve must not extend past the top of the stem",
			);
		});
	}
}
