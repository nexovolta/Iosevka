import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { buildGlyphs } from "@iosevka/font-glyphs";
import * as Geometry from "@iosevka/geometry";

import { getParametersT } from "../src/param/index.mjs";
import { glyphPath } from "../src/glyph-svg.mjs";

await Geometry.Init();
const make = await getParametersT({
	paramsDir: fileURLToPath(new URL("../../../params", import.meta.url)),
});

function horizontalHits(glyph, y) {
	const contours = new Geometry.SimplifyGeometry(glyph.geometry, glyph.gizmo, true).toBezArcs();
	const hits = [];
	for (const contour of contours) for (const arc of contour) {
		let a = glyph.gizmo.unapply(arc.eval(0));
		for (let i = 1; i <= 32; i++) {
			const b = glyph.gizmo.unapply(arc.eval(i / 32));
			if ((a.y <= y && b.y > y) || (b.y <= y && a.y > y)) {
				hits.push(a.x + (b.x - a.x) * (y - a.y) / (b.y - a.y));
			}
			a = b;
		}
	}
	return hits.sort((a, b) => a - b);
}

for (const slope of ["upright", "italic"]) {
	for (const weight of [120, 420, 920]) {
		test(`reversed th follows j hooks at ${weight} ${slope}`, () => {
			const para = make({
				shape: {
					serifs: "sans", spacing: "term", slope, weight, width: 500,
					slopeAngle: slope === "italic" ? 9.4 : 0,
				},
				menu: { family: "Test", version: "34.9.0", width: 5, slope, weight },
				featureControl: { noCvSs: false, noLigation: true },
			});
			const { glyphStore } = buildGlyphs(para, {
				blockIsNeeded: id => id === "Letter-Latin-Lower-T",
				glyphIsNeeded: id => /^tHReversed(?:$|\.)|^tH\/h$/.test(id),
			});
			const glyph = glyphStore.queryByUnicodeEnsured(0x1df64);
			let checked = 0;
			const shapes = new Set();
			for (const [key, variant] of para.variants.primes.get("j").variants) {
				const name = variant.get(glyph);
				if (!name) continue;
				checked++;
				const target = glyphStore.queryByNameEnsured(name);
				assert.equal(name, `tHReversed.${variant.selector.dotlessj}`, key);
				assert.equal(target.advanceWidth, glyph.advanceWidth, key);
				const points = target.geometry.toContours().flat().map(p => target.gizmo.unapply(p));
				assert.ok(points.length && points.every(p => Number.isFinite(p.x) && Number.isFinite(p.y)), key);
				assert.ok(Math.min(...points.map(p => p.y)) >= 2 * para.overshoot - 1, `${key} hook remains at baseline`);
				shapes.add(JSON.stringify(points));
			}
			assert.ok(checked > 20, `only ${checked} j variants mapped`);
			assert.ok(shapes.size >= 5, `only ${shapes.size} distinct hook shapes`);
			for (const suffix of ["straightSerifless", "bentHookSerifless", "cornerHookSerifless"]) {
				const target = glyphStore.queryByNameEnsured(`tHReversed.${suffix}`);
				const hits = horizontalHits(target, (para.ascender + para.xHeight) / 2);
				assert.equal(hits.length, 4, suffix);
				const leftWidth = hits[1] - hits[0];
				const rightWidth = hits[3] - hits[2];
				assert.ok(Math.abs(leftWidth - rightWidth) < 1, `${suffix}: ${leftWidth} vs ${rightWidth}`);
			}
			for (const suffix of ["bentHookSerifless", "narrowBentHookSerifless"]) {
				const target = glyphStore.queryByNameEnsured(`tHReversed.${suffix}`);
				const hits = horizontalHits(target, para.stroke * 0.25);
				const stem = horizontalHits(target, (para.ascender + para.xHeight) / 2);
				assert.ok(hits.length >= 4 && hits[0] < (stem[0] + stem[1]) / 2,
					`${suffix}: hook must reach the baseline`);
			}
		});
	}
}

for (const selection of ["straight-line", "serifless", "flat-hooked-serifless", "corner-hooked-serifless", "plain-top-diagonal-cut"]) {
	test(`reversed th follows configured j ${selection} without CV features`, () => {
		const para = make({
			shape: { serifs: "sans", spacing: "term", slope: "upright", weight: 420, width: 500 },
			menu: { family: "Test", version: "34.9.0", width: 5, slope: "upright", weight: 420 },
			featureControl: { noCvSs: true, noLigation: true },
			variants: { design: { j: selection } },
		});
		const { glyphStore } = buildGlyphs(para, {
			blockIsNeeded: id => id === "Letter-Latin-Lower-T",
			glyphIsNeeded: id => /^tHReversed(?:$|\.)|^tH\/h$/.test(id),
		});
		const suffix = para.variants.primes.get("j").variants.get(selection).selector.dotlessj;
		assert.equal(glyphPath(glyphStore.queryByUnicodeEnsured(0x1df64)),
			glyphPath(glyphStore.queryByNameEnsured(`tHReversed.${suffix}`)));
	});
}
