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
	blockIsNeeded: id => id === "Letter-Latin-Glottal-Stop",
	glyphIsNeeded: id => /^(?:glottalStop|revGlottalStop|invGlottalStop|capGlottalStop|revCapGlottalStop|smallGlottalStop|revSmallGlottalStop|tsLig|mdfGlottalStop|mdfRevGlottalStop)/.test(id),
};
function parameters(variant, enableCv = false, slope = "upright", weight = 420) {
	return make({
		shape: { serifs: "sans", slope, slopeAngle: slope === "italic" ? 10 : 0, spacing: "term", weight, width: 500 },
		menu: { family: "Glottal variants", version: "34.9.0", width: 5, slope, weight },
		variants: { design: { "glottal-stop": variant } },
		featureControl: { noCvSs: !enableCv, noLigation: true },
	});
}

test("palatal glottal stop follows every selected body and terminal", () => {
	const base = parameters("smooth");
	for (const [key, variant] of base.variants.primes.get("glottal-stop").variants) {
		assert.equal(variant.selector["revGlottalStop/palatalBase"], variant.selector.glottalStop, key);
	}
	for (const key of ["smooth", "smooth-vertical-cut", "corner-diagonal-cut", "smooth-flat-hooked-base-serifed"]) {
		const para = parameters(key);
		const store = buildGlyphs(para, filter).glyphStore;
		const reverse = store.queryByUnicodeEnsured(0x295);
		const palatalBase = store.queryByNameEnsured("revGlottalStop/palatalBase");
		assert.equal(glyphPath(palatalBase), glyphPath(reverse), key);
		assert.ok(store.queryByUnicodeEnsured(0x1df3a), key);
	}
});

test("hooked glottal stop retains live variants", () => {
	const para = parameters("smooth", true);
	const store = buildGlyphs(para, filter).glyphStore;
	const glyph = store.queryByUnicodeEnsured(0x1df3a);
	const tag = para.variants.primes.get("glottal-stop").tag;
	const variants = AnyCv.query(glyph).filter(gr => gr.tag === tag).map(gr => store.queryByName(gr.get(glyph))).filter(Boolean);
	assert.ok(variants.some(alt => glyphPath(alt) !== glyphPath(glyph)));
});

test("inverted curly-tail glottal follows the body and base serif", () => {
	const paths = ["smooth", "corner", "smooth-base-serifed"].map(key =>
		glyphPath(buildGlyphs(parameters(key), filter).glyphStore.queryByUnicodeEnsured(0x1df0e)));
	assert.notEqual(paths[0], paths[1]);
	assert.notEqual(paths[0], paths[2]);
	const para = parameters("smooth", true);
	const store = buildGlyphs(para, filter).glyphStore;
	const glyph = store.queryByUnicodeEnsured(0x1df0e);
	const tag = para.variants.primes.get("glottal-stop").tag;
	assert.ok(AnyCv.query(glyph).filter(gr => gr.tag === tag)
		.map(gr => store.queryByName(gr.get(glyph))).filter(Boolean)
		.some(alt => glyphPath(alt) !== glyphPath(glyph)));
});

test("glottal derivatives build for all styles in thin and heavy weights", () => {
	const ids = [0x294, 0x295, 0x296, 0x241, 0x242, 0xa7ce, 0xa7cf, 0x1be, 0x2a1, 0x2a2, 0x1df0e, 0x1df3a, 0x1df56];
	for (const slope of ["upright", "italic"]) for (const weight of [120, 920]) {
		for (const [key] of parameters("smooth").variants.primes.get("glottal-stop").variants) {
			const store = buildGlyphs(parameters(key, false, slope, weight), filter).glyphStore;
			for (const cp of ids) {
				assert.ok(glyphPath(store.queryByUnicodeEnsured(cp)), `${slope} ${weight} ${key} U+${cp.toString(16)}`);
			}
		}
	}
});
