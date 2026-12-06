import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { buildGlyphs } from "@iosevka/font-glyphs";
import * as Geometry from "@iosevka/geometry";
import { buildCVSS } from "../../../packages/font-otl/lib/gsub-cv-ss.mjs";
import { CreateEmptyTable } from "../../../packages/font-otl/lib/table-util.mjs";
import { glyphPath } from "../../../packages/font/src/glyph-svg.mjs";
import { getParametersT } from "../../../packages/font/src/param/index.mjs";

const paramsDir = fileURLToPath(new URL("../../../params", import.meta.url));
const styles = [
	["closed", "Closed"],
	["open", "Open"],
	["broken-rising", "BrokenRising"],
	["broken-falling", "BrokenFalling"],
];
const heights = [["low", "Low"], ["mid", "Mid"], ["high", "High"]];
const serifs = [["serifless", "Serifless"], ["motion-serifed", "MotionSerifed"], ["serifed", "Serifed"]];

function contours(glyph) {
	return new Geometry.SimplifyGeometry(glyph.geometry, glyph.gizmo, true).toBezArcs();
}

function bounds(glyph) {
	const points = contours(glyph).flat().flatMap((arc) =>
		Array.from({ length: 16 }, (_, i) => glyph.gizmo.unapply(arc.eval(i / 16))),
	);
	return {
		minX: Math.min(...points.map((p) => p.x)),
		maxX: Math.max(...points.map((p) => p.x)),
		minY: Math.min(...points.map((p) => p.y)),
		maxY: Math.max(...points.map((p) => p.y)),
	};
}

function bowlBounds(glyph) {
	const points = contours(glyph).flat().flatMap((arc) =>
		Array.from({ length: 32 }, (_, i) => glyph.gizmo.unapply(arc.eval(i / 32))),
	).filter((p) => p.x > glyph.advanceWidth * 0.6);
	return { min: Math.min(...points.map((p) => p.y)), max: Math.max(...points.map((p) => p.y)) };
}

test("capital Thorn selectors preserve legacy ranks and apply independently", async () => {
	await Geometry.Init();
	const make = await getParametersT({ paramsDir });
	const para = make({
		shape: { serifs: "sans", spacing: "normal", weight: 400, width: 500, slope: "italic", slopeAngle: 9.4 },
		menu: { family: "Thorn test", version: "34.9.0", width: 5, slope: "italic", weight: 400 },
		featureControl: { noCvSs: false, noLigation: true },
	});
	const filter = {
		blockIsNeeded: (id) => id === "Letter-Latin-Upper-Thorn",
		glyphIsNeeded: (id) => /^(?:Thorn|Sho|grek\/Sho)/.test(id),
	};
	const store = buildGlyphs(para, filter).glyphStore;
	const prime = para.variants.primes.get("capital-thorn");
	const gsub = CreateEmptyTable();
	buildCVSS(gsub, para, store);
	gsub.finalize();
	const alternates = gsub.lookups[`lookup_cv_alternates_${prime.tag}`].substitutions;
	assert.equal(prime.variants.get("serifless").rank, 1);
	assert.equal(prime.variants.get("asymmetric-serifless").rank, 7);
	assert.equal(prime.variants.get("asymmetric-open-serifed").rank, 12);
	for (const [top, topSuffix] of styles)
		for (const [bottom, bottomSuffix] of styles)
			for (const [serif, serifSuffix] of serifs) {
				const prefix = `independentTop${topSuffix}Bottom${bottomSuffix}`;
				for (const [height, heightSuffix] of heights) {
					const key = `top-${top}-bottom-${bottom}-${height}-${serif}`;
					const cv = prime.variants.get(key);
					assert.ok(cv, key);
					for (const [name, expected] of [
						["Thorn", `Thorn.${prefix}${heightSuffix}${serifSuffix}`],
						["grek/Sho", `Sho.${prefix}${heightSuffix}${serifSuffix}`],
						["ThornStroke", `ThornStroke.${prefix}${serifSuffix}`],
						["ThornStrokeBottom", `ThornStrokeBottom.${prefix}${serifSuffix}`],
					]) {
						const root = store.queryByNameEnsured(name);
						assert.equal(cv.get(root), expected, `${key} ${name}`);
						assert.equal(alternates[name][cv.rank - 1], expected, `${key} ${name} OpenType alternate`);
						assert.ok(glyphPath(store.queryByNameEnsured(expected)), `${key} ${name}`);
					}
				}
				const sho = heights.map(([, height]) => glyphPath(store.queryByNameEnsured(`Sho.${prefix}${height}${serifSuffix}`)));
				assert.equal(new Set(sho).size, 1, `${prefix}: Sho bowl follows Thorn height`);
			}
	const root = store.queryByNameEnsured("grek/Sho");
	const dependencies = root._m_dependencyManager.traverseDependencies([root]);
	assert.equal(glyphPath(buildGlyphs(para, dependencies).glyphStore.queryByNameEnsured("grek/Sho")), glyphPath(root));
});

test("Thorn and Sho bowl joins stay connected across styles and weights", async () => {
	await Geometry.Init();
	const make = await getParametersT({ paramsDir });
	for (const width of [400, 500, 600])
	for (const slope of ["upright", "italic"])
		for (const weight of [120, 400, 900]) {
			const para = make({
				shape: { serifs: "sans", spacing: "normal", weight, width, slope, slopeAngle: slope === "italic" ? 9.4 : 0 },
				menu: { family: "Thorn test", version: "34.9.0", width: 5, slope, weight },
				featureControl: { noCvSs: true, noLigation: true },
			});
			const store = buildGlyphs(para, {
				blockIsNeeded: (id) => id === "Letter-Latin-Upper-Thorn",
				glyphIsNeeded: (id) => /^(?:Thorn|Sho)\.independent/.test(id),
			}).glyphStore;
			for (const [top, topSuffix] of styles)
				for (const [bottom, bottomSuffix] of styles)
					for (const [, serifSuffix] of serifs) {
						const prefix = `independentTop${topSuffix}Bottom${bottomSuffix}`;
						const expected = (top === "open") === (bottom === "open") ? 2 : 1;
						for (const [, heightSuffix] of heights) {
							const glyph = store.queryByNameEnsured(`Thorn.${prefix}${heightSuffix}${serifSuffix}`);
							assert.equal(contours(glyph).length, expected, `${slope} ${weight} ${prefix} ${heightSuffix} ${serifSuffix}`);
						}
						const sho = store.queryByNameEnsured(`Sho.${prefix}${serifSuffix}`);
						assert.equal(contours(sho).length, expected, `Sho ${slope} ${weight} ${prefix} ${serifSuffix}`);
					}
			const thorn = store.queryByNameEnsured("Thorn.independentTopClosedBottomClosedMidSerifless");
			const sho = store.queryByNameEnsured("Sho.independentTopClosedBottomClosedSerifless");
			const tb = bounds(thorn);
			const sb = bounds(sho);
			assert.ok(sb.maxX > tb.maxX + 0.03 * thorn.advanceWidth, `${width} ${slope} ${weight}: Sho bowl should be wider`);
			const thornBowl = bowlBounds(thorn);
			const shoBowl = bowlBounds(sho);
			assert.ok(shoBowl.min < thornBowl.min && shoBowl.max > thornBowl.max, `${width} ${slope} ${weight}: Sho bowl should be larger`);
			const bottoms = heights.map(([, height]) =>
				bowlBounds(store.queryByNameEnsured(`Thorn.independentTopClosedBottomClosed${height}Serifless`)).min,
			);
			assert.ok(bottoms[0] < bottoms[1] - 0.07 * para.cap);
			assert.ok(bottoms[1] < bottoms[2] - 0.07 * para.cap);
		}
});
