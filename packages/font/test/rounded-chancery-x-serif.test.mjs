import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { buildGlyphs } from "@iosevka/font-glyphs";
import * as Geometry from "@iosevka/geometry";
import { Boolean as BooleanGeom } from "typo-geom";

import { getParametersT } from "../src/param/index.mjs";

await Geometry.Init();
const make = await getParametersT({
	paramsDir: fileURLToPath(new URL("../../../params", import.meta.url)),
});

function horizontalHits(glyph, contours, y) {
	const hits = [];
	for (const contour of contours) for (const arc of contour) {
		let a = glyph.gizmo.unapply(arc.eval(0));
		for (let i = 1; i <= 64; i++) {
			const b = glyph.gizmo.unapply(arc.eval(i / 64));
			if ((a.y <= y && b.y > y) || (b.y <= y && a.y > y)) {
				hits.push(a.x + (b.x - a.x) * (y - a.y) / (b.y - a.y));
			}
			a = b;
		}
	}
	return hits.sort((a, b) => a - b);
}

for (const weight of [120, 260, 420, 530, 700, 795, 920]) {
	test(`italic rounded chancery x serifs at ${weight}`, () => {
		const para = make({
			shape: {
				serifs: "sans",
				spacing: "term",
				slope: "italic",
				slopeAngle: 9.4,
				weight,
				width: 500,
			},
			menu: { family: "Test", version: "34.9.0", width: 5, slope: "italic", weight },
			featureControl: { noCvSs: false, noLigation: true },
		});
		const { glyphStore } = buildGlyphs(para, {
			blockIsNeeded: id => id === "Letter-Latin-X",
			glyphIsNeeded: id => /^(?:x|X)(?:[/.]|$)/.test(id),
		});
		for (const letter of ["x", "X"]) {
			const serifed = glyphStore.queryByNameEnsured(`${letter}.roundedChancerySerifed`);
			const plain = glyphStore.queryByNameEnsured(`${letter}.roundedChancery`);
			const contours = serifed.geometry.toBezArcs();
			assert.equal(contours.length, 3, "body and both serifs must be present");
			assert.deepEqual(contours[0], plain.geometry.toBezArcs()[0], "rounded curves must be unchanged");
			assert.equal(BooleanGeom.removeOverlap(contours, "nonZero", 16384).length, 1, "serifs must join the body");
			const simplified = new Geometry.SimplifyGeometry(serifed.geometry, serifed.gizmo, true).toBezArcs();
			const plainContours = new Geometry.SimplifyGeometry(plain.geometry, plain.gizmo, true).toBezArcs();
			const height = letter === "x" ? para.xHeight : para.cap;
			for (const fraction of [0.1, 0.25, 0.4]) {
				for (const [y, top] of [[height - fraction * para.stroke, true], [fraction * para.stroke, false]]) {
					const bodyHits = horizontalHits(plain, plainContours, y);
					const resultHits = horizontalHits(serifed, simplified, y);
					assert.equal(resultHits.length, bodyHits.length, "curve and serif join must not create extra crossings");
					for (let i = 0; i < bodyHits.length; i++) {
						if ((top && i === 0) || (!top && i === bodyHits.length - 1)) continue;
						assert.ok(Math.abs(bodyHits[i] - resultHits[i]) < 0.1, "serif must not protrude into the outer curve");
					}

					for (const weight of [120, 420, 800]) {
						test(`upright rounded chancery x serifs extend outward at ${weight}`, () => {
							const para = make({
								shape: { serifs: "sans", spacing: "term", slope: "upright", weight, width: 500 },
								menu: { family: "Test", version: "34.9.0", width: 5, slope: "upright", weight },
								featureControl: { noCvSs: false, noLigation: true },
							});
							const { glyphStore } = buildGlyphs(para, {
								blockIsNeeded: id => id === "Letter-Latin-X",
								glyphIsNeeded: id => /^(?:x|X)(?:[/.]|$)/.test(id),
							});
							for (const letter of ["x", "X"]) {
								const serifed = glyphStore.queryByNameEnsured(`${letter}.roundedChancerySerifed`);
								const plain = glyphStore.queryByNameEnsured(`${letter}.roundedChancery`);
								const body = plain.geometry.toBezArcs()[0].flatMap(arc =>
									[serifed.gizmo.unapply(arc.a).x, serifed.gizmo.unapply(arc.d).x],
								);
								const slabs = serifed.geometry.toBezArcs().slice(-2).map(contour =>
									contour.flatMap(arc => Array.from({ length: 17 }, (_, i) =>
										serifed.gizmo.unapply(arc.eval(i / 16)).x)),
								);
								assert.ok(Math.min(...slabs[0]) < Math.min(...body), `${letter}: upper serif extends left`);
								assert.ok(Math.max(...slabs[1]) > Math.max(...body), `${letter}: lower serif extends right`);
							}
						});
					}
				}
			}
			if (weight <= 260 || weight >= 700) {
				const midHits = horizontalHits(serifed, simplified, height / 2);
				assert.equal(midHits.length, 2, "center stroke must be continuous");
				const mainWidth = midHits[1] - midHits[0];
				for (const [index, serif] of contours.slice(1).entries()) {
					const ys = serif.flatMap(arc =>
						Array.from({ length: 17 }, (_, i) => serifed.gizmo.unapply(arc.eval(i / 16)).y),
					);
					const low = Math.min(...ys);
					const high = Math.max(...ys);
					const y = index === 0 ? low + 0.1 * (high - low) : high - 0.1 * (high - low);
					const hits = horizontalHits(serifed, simplified, y);
					assert.ok(hits.length >= 4 && hits.length % 2 === 0, "serif tip must be separate from the opposite stroke");
					const width = index === 0 ? hits[1] - hits[0] : hits.at(-1) - hits.at(-2);
					const ratio = width / mainWidth;
					if (weight <= 260) {
						assert.ok(ratio > 0.94 && ratio < 1.06, `thin serif / stroke ratio: ${ratio}`);
					} else {
						assert.ok(ratio > 0.83 && ratio < 0.98, `heavy serif / stroke ratio: ${ratio}`);
					}
				}
			}
		}
	});
}
