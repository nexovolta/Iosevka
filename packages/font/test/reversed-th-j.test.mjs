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
	for (const weight of [120, 260, 420, 530, 700, 795, 920]) {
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
			assert.equal(
				glyphPath(glyphStore.queryByNameEnsured("tHReversed.narrowBentHookSerifless")),
				glyphPath(glyphStore.queryByNameEnsured("tHReversed.bentHookSerifless")),
				"narrow bent hook must reuse the regular bent hook",
			);
			const flat = glyphStore.queryByNameEnsured("tHReversed.flatHookSerifless");
			const corner = glyphStore.queryByNameEnsured("tHReversed.cornerHookSerifless");
			const flatContours = new Geometry.SimplifyGeometry(flat.geometry, flat.gizmo, true).toBezArcs();
			const cornerContours = new Geometry.SimplifyGeometry(corner.geometry, corner.gizmo, true).toBezArcs();
			assert.equal(cornerContours.length, flatContours.length, "serif must join without creating extra contours");
			const serifY = para.stroke + 0.2 * para.jhook + 0.25 * para.stroke;
			assert.ok(horizontalHits(corner, serifY)[0] < horizontalHits(flat, serifY)[0],
				"corner hook serif must remain visible as weight increases");
			const aboveSerifY = 1.4 * para.stroke + 0.2 * para.jhook;
			const flatHits = horizontalHits(flat, aboveSerifY);
			const cornerHits = horizontalHits(corner, aboveSerifY);
			const centeringShift = cornerHits.at(-1) - flatHits.at(-1);
			assert.ok(flatHits.length === cornerHits.length &&
				flatHits.every((x, i) => Math.abs(x + centeringShift - cornerHits[i]) < 0.01),
			"corner hook must retain the flat-hook outline above the serif");
			for (const fraction of [0.2, 0.5, 0.8]) {
				const f = horizontalHits(flat, fraction * para.stroke);
				const c = horizontalHits(corner, fraction * para.stroke);
				assert.ok(f.length === c.length &&
					f.slice(1).every((x, i) => Math.abs(x + centeringShift - c[i + 1]) < 0.05),
				"serif must not protrude from the hook's outer curve");
			}
		});
	}
}

for (const selection of ["straight-line", "serifless", "narrow-serifless", "flat-hooked-serifless", "corner-hooked-serifless", "plain-top-diagonal-cut"]) {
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
