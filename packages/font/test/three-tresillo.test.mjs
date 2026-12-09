import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { buildGlyphs } from "@iosevka/font-glyphs";
import * as Geometry from "@iosevka/geometry";
import { AnyCv, CvDecompose } from "@iosevka/glyph/relation";
import { getParametersT } from "../src/param/index.mjs";
import { glyphPath } from "../src/glyph-svg.mjs";

await Geometry.Init();
const make = await getParametersT({ paramsDir: fileURLToPath(new URL("../../../params", import.meta.url)) });
const filter = {
	blockIsNeeded: id => ["Digits-Three", "Digits-Three-Top", "Letter-Cyrillic-Ze"].includes(id),
	glyphIsNeeded: id => /^(?:three|Tresillo|tresillo|cyrl\/(?:Ksi|ksi)\/base)/.test(id),
};
function parameters(three, slope = "upright", weight = 420, enableCv = false) {
	return make({
		shape: { serifs: "sans", slope, slopeAngle: slope === "italic" ? 10 : 0, spacing: "term", weight, width: 500 },
		menu: { family: "Tresillo variants", version: "34.9.0", width: 5, slope, weight },
		variants: { design: { three } },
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
function verticalBounds(glyph) {
	let min = Infinity, max = -Infinity;
	for (const contour of new Geometry.SimplifyGeometry(glyph.geometry, glyph.gizmo, true).toBezArcs()) {
		for (const arc of contour) for (let k = 0; k <= 120; k++) {
			const y = glyph.gizmo.unapply(arc.eval(k / 120)).y;
			min = Math.min(min, y);
			max = Math.max(max, y);
		}
	}
	return [min, max];
}

test("three and tresillo build for every selector in thin and heavy upright and italic", () => {
	for (const slope of ["upright", "italic"]) for (const weight of [120, 920]) {
	for (const [key] of parameters("rounded").variants.primes.get("three").variants) {
		const store = buildGlyphs(parameters(key, slope, weight), filter).glyphStore;
		for (const cp of [0x33, 0xa72a, 0xa72b]) {
			assert.ok(glyphPath(store.queryByUnicodeEnsured(cp)), `${slope} ${weight} ${key} U+${cp.toString(16)}`);
		}
	}
	}
});

test("tresillo follows independently selected hooks and flat-top constructions", () => {
	for (const cp of [0xa72a, 0xa72b]) {
		const path = variant => glyphPath(buildGlyphs(parameters(variant), filter).glyphStore.queryByUnicodeEnsured(cp));
		assert.notEqual(path("rounded"), path("top-flat-hooked-bottom-rounded"));
		assert.notEqual(path("rounded"), path("top-rounded-bottom-flat-hooked"));
		assert.notEqual(path("flat-top"), path("flat-top-broken"));
		assert.notEqual(path("flat-top-broken"), path("flat-top-broken-alt"));
		assert.notEqual(path("flat-top-broken-alt"), path("flat-top-broken-alt-serifed"));
		assert.notEqual(path("flat-top-broken-alt"), path("flat-top-broken-alt-flat-hooked"));
	}
});

test("lowercase tresillo spans ascender to descender for each construction", () => {
	for (const slope of ["upright", "italic"]) for (const weight of [120, 420, 920]) {
		for (const variant of ["rounded", "top-flat-hooked-bottom-corner-hooked", "flat-top", "flat-top-broken", "flat-top-broken-alt", "flat-top-broken-alt-serifed-corner-hooked"]) {
			const para = parameters(variant, slope, weight);
			const glyph = buildGlyphs(para, filter).glyphStore.queryByUnicodeEnsured(0xa72b);
			const [bottom, top] = verticalBounds(glyph);
			assert.ok(bottom <= para.descender + 2 && bottom >= para.descender - 0.06 * para.cap, `${slope} ${weight} ${variant} bottom=${bottom}`);
			assert.ok(Math.abs(top - para.ascender) < 0.06 * para.cap, `${slope} ${weight} ${variant} top=${top}`);
		}
	}
});

test("tresillo retains live three variants", () => {
	const para = parameters("rounded", "upright", 420, true);
	const store = buildGlyphs(para, filter).glyphStore;
	const tag = para.variants.primes.get("three").tag;
	for (const cp of [0xa72a, 0xa72b]) {
		const glyph = store.queryByUnicodeEnsured(cp);
		assert.ok(AnyCv.query(glyph).filter(gr => gr.tag === tag)
			.map(gr => store.queryByName(gr.get(glyph))).filter(Boolean)
			.some(alt => glyphPath(alt) !== glyphPath(glyph)));
	}
});

test("broken-alt middle bar extends left of the diagonal at every weight", () => {
	for (const slope of ["upright", "italic"]) for (const weight of [120, 420, 920]) {
		const para = parameters("flat-top-broken-alt", slope, weight);
		const store = buildGlyphs(para, filter).glyphStore;
		const glyph = store.queryByUnicodeEnsured(0x33);
		const yBar = 0.56 * para.cap;
		const bar = crossings(glyph, yBar);
		const diagonal = crossings(glyph, yBar + para.stroke / 2 + 0.02 * para.cap);
		assert.ok(bar.length && diagonal.length, `${slope} ${weight}`);
		assert.ok(diagonal[0] - bar[0] >= 0.08 * para.width, `${slope} ${weight}`);
	}
});

test("flat-top tresillos have a chamfer at the diagonal's upper corner", () => {
	for (const slope of ["upright", "italic"]) for (const weight of [120, 420, 920]) {
		for (const variant of ["flat-top", "flat-top-broken", "flat-top-broken-alt", "flat-top-serifed-corner-hooked", "flat-top-broken-serifed-corner-hooked", "flat-top-broken-alt-serifed-corner-hooked"]) {
			const para = parameters(variant, slope, weight);
			const store = buildGlyphs(para, filter).glyphStore;
			for (const [cp, top] of [[0xa72a, para.cap], [0xa72b, para.ascender]]) {
				const glyph = store.queryByUnicodeEnsured(cp);
				const height = cp === 0xa72b ? top - para.descender : top;
				const chamfer = Math.min(para.stroke * 0.9, height * 0.1);
				const upper = crossings(glyph, top - chamfer * 0.1);
				const lower = crossings(glyph, top - chamfer * 0.9);
				assert.ok(upper.length && lower.length, `${slope} ${weight} ${variant} U+${cp.toString(16)}`);
				assert.ok(upper[0] > lower[0] + chamfer * 0.5, `${slope} ${weight} ${variant} U+${cp.toString(16)} upper=${upper[0]} lower=${lower[0]} chamfer=${chamfer}`);
			}
		}
	}
});

test("serifed flat-top tresillos attach the top serif to the bar", () => {
	for (const slope of ["upright", "italic"]) for (const weight of [120, 420, 920]) {
		for (const variant of ["flat-top-serifed-corner-hooked", "flat-top-broken-serifed-corner-hooked", "flat-top-broken-alt-serifed-corner-hooked"]) {
			const para = parameters(variant, slope, weight);
			const store = buildGlyphs(para, filter).glyphStore;
			for (const [cp, top] of [[0xa72a, para.cap], [0xa72b, para.ascender]]) {
				const glyph = store.queryByUnicodeEnsured(cp);
				const bar = crossings(glyph, top - 0.5 * para.stroke);
				const serif = crossings(glyph, top - 1.1 * para.stroke);
				assert.ok(bar.length && serif.length, `${slope} ${weight} ${variant} U+${cp.toString(16)}`);
				assert.ok(Math.abs(bar[bar.length - 1] - serif[serif.length - 1]) < 0.04 * para.width, `${slope} ${weight} ${variant} U+${cp.toString(16)}`);
			}
		}
	}
});

test("broken-alt follows through to both Cyrillic ksi cases and every tail", () => {
	for (const slope of ["upright", "italic"]) for (const weight of [120, 420, 920]) {
		for (const variant of ["flat-top-broken-alt", "flat-top-broken-alt-serifed"]) {
			const store = buildGlyphs(parameters(variant, slope, weight), filter).glyphStore;
			const top = variant.endsWith("serifed") ? "flatTopBrokenAltSerifed" : "flatTopBrokenAlt";
			for (const id of ["cyrl/Ksi/base", "cyrl/ksi/base"]) {
				assert.equal(glyphPath(store.queryByNameEnsured(id)), glyphPath(store.queryByNameEnsured(`${id}.${top}.curly`)));
				for (const tail of ["curly", "straightTail", "diagonalTail", "straightTailSharpCorner", "diagonalTailSharpCorner"]) {
					assert.ok(glyphPath(store.queryByNameEnsured(`${id}.${top}.${tail}`)), `${slope} ${weight} ${id} ${top} ${tail}`);
				}
				assert.notEqual(glyphPath(store.queryByNameEnsured(id)), glyphPath(store.queryByNameEnsured(`${id}.flatTopBroken.curly`)));
			}
		}
	}
});

test("accented Cyrillic ksi inherits the broken-alt selector", () => {
	const ksiFilter = {
		blockIsNeeded: id => ["Digits-Three", "Digits-Three-Top", "Letter-Cyrillic-Ze", "Mark-Above", "AutoBuild-Accents"].includes(id),
		glyphIsNeeded: id => /^(?:three|cyrl\/(?:Ksi|ksi)\/base|caronAbove|uni046[EF])/.test(id),
	};
	const para = parameters("flat-top-broken-alt", "upright", 420, true);
	const store = buildGlyphs(para, ksiFilter, true).glyphStore;
	const tag = para.variants.primes.get("three").tag;
	for (const cp of [0x46e, 0x46f]) {
		const glyph = store.queryByUnicodeEnsured(cp);
		assert.ok(glyphPath(glyph));
		const components = CvDecompose.get(glyph).map(name => store.queryByNameEnsured(name));
		assert.ok(components.some(component => AnyCv.query(component).filter(gr => gr.tag === tag)
			.map(gr => store.queryByName(gr.get(component))).filter(Boolean)
			.some(alt => glyphPath(alt) !== glyphPath(component))));
	}
});
