import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { buildGlyphs } from "@iosevka/font-glyphs";
import * as Geometry from "@iosevka/geometry";
import { AnyCv } from "@iosevka/glyph/relation";
import { getParametersT } from "../src/param/index.mjs";
import { glyphPath } from "../src/glyph-svg.mjs";

await Geometry.Init();
const make = await getParametersT({ paramsDir: fileURLToPath(new URL("../../../params", import.meta.url)) });
const filter = {
	blockIsNeeded: id => ["Letter-Latin-W", "Letter-Latin-Anglicana-W", "Letter-Latin-Lower-H"].includes(id),
	glyphIsNeeded: id => /^(?:W|w|smcpW|ww|turnw|cyrl\/(?:We|we)|currency\/wonSign|latn\/wh|AnglicanaW|anglicanaW)/.test(id),
};
const mainFilter = {
	blockIsNeeded: id => id === "Letter-Latin-W",
	glyphIsNeeded: id => /^(?:W|w)/.test(id),
};
function parameters(variant, slope, weight, spacing = "term", enableCv = false) {
	return make({
		shape: { serifs: "sans", slope, slopeAngle: slope === "italic" ? 10 : 0, spacing, weight, width: 500 },
		menu: { family: "Square bottom W", version: "34.9.0", width: 5, slope, weight },
		variants: { design: { "capital-w": variant, w: variant } },
		featureControl: { noCvSs: !enableCv, noLigation: true },
	});
}
function crossings(glyph, y) {
	const xs = [];
	for (const contour of new Geometry.SimplifyGeometry(glyph.geometry, glyph.gizmo, true).toBezArcs()) {
		for (const arc of contour) {
			let a = glyph.gizmo.unapply(arc.eval(0));
			for (let k = 1; k <= 120; k++) {
				const b = glyph.gizmo.unapply(arc.eval(k / 120));
				if ((a.y <= y && b.y > y) || (b.y <= y && a.y > y))
					xs.push(a.x + (b.x - a.x) * (y - a.y) / (b.y - a.y));
				a = b;
			}
		}
	}
	return xs.sort((a, b) => a - b);
}

test("square-bottom W variants and derivatives build across weights and slopes", () => {
	for (const slope of ["upright", "italic"]) for (const weight of [120, 420, 920]) {
		for (const variant of ["square-bottom-flat-serifless", "square-bottom-curly-flat-serifless", "square-bottom-flat-serifed", "square-bottom-curly-flat-motion-serifed"]) {
			const store = buildGlyphs(parameters(variant, slope, weight), filter).glyphStore;
			for (const cp of [0x57, 0x77, 0x1d21, 0x2c72, 0x2c73, 0x1df3f, 0x2ac, 0x28d, 0x51c, 0x51d, 0x20a9, 0xa7c2, 0xa7c3, 0x1df65]) {
				assert.ok(glyphPath(store.queryByUnicodeEnsured(cp)), `${slope} ${weight} ${variant} U+${cp.toString(16)}`);
			}
		}
	}
});

test("square bottoms join all strokes without hairline gaps", () => {
	for (const spacing of ["term", "quasi-proportional"]) for (const slope of ["upright", "italic"]) for (const weight of [120, 420, 920]) {
		for (const variant of ["square-bottom-flat-serifless", "square-bottom-curly-flat-serifless"]) {
			const para = parameters(variant, slope, weight, spacing);
			const store = buildGlyphs(para, mainFilter).glyphStore;
			for (const cp of [0x57, 0x77]) {
				const glyph = store.queryByUnicodeEnsured(cp);
				const baseline = crossings(glyph, 0.1 * para.stroke);
				assert.equal(baseline.length, 2, `${spacing} ${slope} ${weight} ${variant} U+${cp.toString(16)} baseline=${baseline}`);
				const inner = crossings(glyph, 1.8 * para.stroke);
				assert.equal(inner.length, 6, `${spacing} ${slope} ${weight} ${variant} U+${cp.toString(16)} inner=${inner}`);
				assert.ok(inner[2] - inner[1] > 0.03 * para.width && inner[4] - inner[3] > 0.03 * para.width, `${spacing} ${slope} ${weight} ${variant} U+${cp.toString(16)} gaps=${inner}`);
			}
		}
	}
});

test("square-bottom selections remain accessible as live W variants", () => {
	const para = parameters("square-bottom-flat-serifless", "upright", 420, "term", true);
	const store = buildGlyphs(para, filter).glyphStore;
	for (const [cp, prime] of [[0x57, "capital-w"], [0x77, "w"], [0x2c72, "capital-w"], [0x2c73, "w"], [0xa7c2, "capital-w"], [0xa7c3, "w"]]) {
		const glyph = store.queryByUnicodeEnsured(cp);
		const tag = para.variants.primes.get(prime).tag;
		assert.ok(AnyCv.query(glyph).filter(gr => gr.tag === tag)
			.map(gr => store.queryByName(gr.get(glyph))).filter(Boolean)
			.some(alt => glyphPath(alt) !== glyphPath(glyph)), `U+${cp.toString(16)}`);
	}
});

test("all square-bottom serif options resolve for W and w", () => {
	for (const body of ["square-bottom-flat", "square-bottom-curly-flat"]) {
		for (const serif of ["serifless", "motion-serifed", "serifed", "top-right-motion-serifed", "bilateral-motion-serifed"]) {
			const key = `${body}-${serif}`;
			const store = buildGlyphs(parameters(key, "upright", 420), mainFilter).glyphStore;
			for (const cp of [0x57, 0x77, 0x2c72, 0x2c73]) {
				assert.ok(glyphPath(store.queryByUnicodeEnsured(cp)), `${key} U+${cp.toString(16)}`);
			}
		}
	}
});
