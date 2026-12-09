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
	blockIsNeeded: id => ["Digits-Two", "Digits-Seven"].includes(id),
	glyphIsNeeded: id => /^(?:two|seven|turnTwo|turnSeven|RumRotunda|rumRotunda|rRotundaLoop)/.test(id),
};
function parameters(two, seven, slope = "upright", weight = 420, enableCv = false) {
	return make({
		shape: { serifs: "sans", slope, slopeAngle: slope === "italic" ? 10 : 0, spacing: "term", weight, width: 500 },
		menu: { family: "Diagonal numerals", version: "34.9.0", width: 5, slope, weight },
		variants: { design: { two, seven } },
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
function verticalCrossings(glyph, x) {
	const ys = [];
	for (const contour of new Geometry.SimplifyGeometry(glyph.geometry, glyph.gizmo, true).toBezArcs()) {
		for (const arc of contour) {
			let a = glyph.gizmo.unapply(arc.eval(0));
			for (let k = 1; k <= 120; k++) {
				const b = glyph.gizmo.unapply(arc.eval(k / 120));
				if ((a.x <= x && b.x > x) || (b.x <= x && a.x > x))
					ys.push(a.y + (b.y - a.y) * (x - a.x) / (b.x - a.x));
				a = b;
			}
		}
	}
	return ys;
}

test("diagonal 2 and 7 selectors and derivatives build across weights and slopes", () => {
	const primes = parameters("straight-neck-serifless", "straight-serifless").variants.primes;
	const twos = [...primes.get("two").variants.keys()].filter(key => key.includes("diagonal-bottom"));
	const sevens = [...primes.get("seven").variants.keys()].filter(key => key.startsWith("diagonal-top"));
	assert.equal(twos.length, 28);
	assert.equal(sevens.length, 48);
	for (const slope of ["upright", "italic"]) for (const weight of [120, 420, 920]) {
		for (const key of twos) {
			const store = buildGlyphs(parameters(key, "diagonal-top-bend-serifless", slope, weight), filter).glyphStore;
			for (const cp of [0x32, 0x218a, 0xa75c, 0xa75d, 0x1df94])
				assert.ok(glyphPath(store.queryByUnicodeEnsured(cp)), `${slope} ${weight} ${key} U+${cp.toString(16)}`);
			assert.ok(glyphPath(store.queryByNameEnsured("two.onum")), key);
		}
		for (const key of sevens) {
			const store = buildGlyphs(parameters("straight-neck-diagonal-bottom-serifless", key, slope, weight), filter).glyphStore;
			for (const cp of [0x37, 0x218f]) {
				const glyph = store.queryByUnicodeEnsured(cp);
				assert.ok(glyphPath(glyph), `${slope} ${weight} ${key} U+${cp.toString(16)}`);
				assert.equal(new Geometry.SimplifyGeometry(glyph.geometry, glyph.gizmo, true).toBezArcs().length, 1, `${slope} ${weight} ${key} U+${cp.toString(16)}`);
			}
			assert.ok(glyphPath(store.queryByNameEnsured("seven.onum")), key);
		}
	}
});

test("diagonal numeral variants remain available through character variants", () => {
	const para = parameters("straight-neck-diagonal-bottom-serifless", "diagonal-top-bend-serifless", "upright", 420, true);
	const store = buildGlyphs(para, filter).glyphStore;
	for (const [cp, prime] of [[0x32, "two"], [0xa75c, "two"], [0xa75d, "two"], [0x1df94, "two"], [0x37, "seven"]]) {
		const glyph = store.queryByUnicodeEnsured(cp);
		const tag = para.variants.primes.get(prime).tag;
		assert.ok(AnyCv.query(glyph).filter(gr => gr.tag === tag)
			.map(gr => store.queryByName(gr.get(glyph))).filter(Boolean)
			.some(alt => glyphPath(alt) !== glyphPath(glyph)), `U+${cp.toString(16)}`);
	}
});

test("heavy diagonal rum rotunda keeps a connected upper bowl", () => {
	for (const slope of ["upright", "italic"]) {
		const para = parameters("straight-neck-diagonal-bottom-serifless", "diagonal-top-bend-serifless", slope, 920);
		const glyph = buildGlyphs(para, filter).glyphStore.queryByUnicodeEnsured(0xa75c);
		const xs = crossings(glyph, para.cap * 0.9);
		assert.equal(xs.length, 2, `${slope} ${xs}`);
		assert.ok(xs[1] - xs[0] > 0.3 * para.width, `${slope} ${xs}`);
	}
});

test("diagonal seven crossbar extends across both sides of the stem", () => {
	for (const slope of ["upright", "italic"]) for (const weight of [120, 420, 920]) {
		for (const body of ["straight", "bend", "curly", "square", "vertical-top", "vertical-bottom"]) {
			const para = parameters("straight-neck-diagonal-bottom-serifless", `diagonal-top-${body}-serifless`, slope, weight);
			const barPara = parameters("straight-neck-diagonal-bottom-serifless", `diagonal-top-${body}-serifless-crossbar`, slope, weight);
			const stem = buildGlyphs(para, filter).glyphStore.queryByUnicodeEnsured(0x37);
			const bar = buildGlyphs(barPara, filter).glyphStore.queryByUnicodeEnsured(0x37);
			const y = (para.cap - para.stroke / 4) / 2;
			const xs = crossings(stem, y);
			const bx = crossings(bar, y);
			assert.equal(xs.length, 2, `${slope} ${weight} ${body} stem=${xs}`);
			assert.equal(bx.length, 2, `${slope} ${weight} ${body} crossbar=${bx}`);
			assert.ok(bx[0] < xs[0] && bx[1] > xs[1], `${slope} ${weight} ${body} stem=${xs} crossbar=${bx}`);
		}
	}
});

test("diagonal bars join their numeral stems as a single outline", () => {
	for (const slope of ["upright", "italic"]) for (const weight of [120, 420, 920]) {
		for (const body of ["straight", "bend", "curly", "square", "vertical-top", "vertical-bottom"]) {
			for (const neck of ["straight", "curly"]) {
				const para = parameters(`${neck}-neck-diagonal-bottom-serifless`, `diagonal-top-${body}-serifless`, slope, weight);
				const store = buildGlyphs(para, filter).glyphStore;
				for (const cp of [0x32, 0x37, 0xa75c, 0xa75d]) {
					const glyph = store.queryByUnicodeEnsured(cp);
					const outlines = new Geometry.SimplifyGeometry(glyph.geometry, glyph.gizmo, true).toBezArcs();
					assert.equal(outlines.length, 1, `${slope} ${weight} ${neck} ${body} U+${cp.toString(16)}`);
				}
			}
		}
	}
});

test("diagonal bars have parallel straight edges at every weight and slope", () => {
	for (const slope of ["upright", "italic"]) for (const weight of [120, 420, 920]) {
		const para = parameters("straight-neck-diagonal-bottom-serifless", "diagonal-top-bend-serifless", slope, weight);
		const store = buildGlyphs(para, filter).glyphStore;
		for (const [cp, fractions] of [[0x32, [0.7, 0.85]], [0x37, [0.1, 0.25]]]) {
			const glyph = store.queryByUnicodeEnsured(cp);
			for (const fraction of fractions) {
				const x = para.sb + fraction * (para.width - 2 * para.sb);
				const edge = cp === 0x32 ? 0.08 * para.cap * (1 - fraction) : para.cap * (1 - 0.06 * fraction);
				const expected = cp === 0x32 ? [edge, edge + para.stroke] : [edge, edge - para.stroke];
				const ys = verticalCrossings(glyph, x);
				for (const y of expected) assert.ok(ys.some(actual => Math.abs(actual - y) < 2), `${slope} ${weight} U+${cp.toString(16)} x=${x} expected=${y} got=${ys}`);
			}
		}
	}
});

test("diagonal two necks reach the baseline and join the bar without gaps", () => {
	for (const slope of ["upright", "italic"]) for (const weight of [120, 420, 920]) {
		for (const neck of ["straight", "curly"]) for (const serif of ["serifless", "serifed"]) {
			const key = `${neck}-neck-diagonal-bottom-${serif}`;
			const para = parameters(key, "diagonal-top-straight-serifless", slope, weight);
			const glyph = buildGlyphs(para, filter).glyphStore.queryByUnicodeEnsured(0x32);
			const contours = new Geometry.SimplifyGeometry(glyph.geometry, glyph.gizmo, true).toBezArcs();
			const segments = contours.flatMap(contour => contour.map(arc => [glyph.gizmo.unapply(arc.eval(0)), glyph.gizmo.unapply(arc.eval(1))]));
			assert.ok(segments.some(([a, b]) =>
				Math.abs(a.y) < 1 && Math.abs(b.y) < 1 &&
				Math.abs(a.x - b.x) > para.stroke * 0.3 &&
				Math.max(a.x, b.x) < para.width * 0.6), `${slope} ${weight} ${key} baseline`);
			if (para.stroke > 0.08 * para.cap) {
				const y = (para.stroke + 0.08 * para.cap) / 2;
				const xs = crossings(glyph, y);
				assert.equal(xs.length, 2, `${slope} ${weight} ${key} bar join=${xs}`);
			}
			for (const fraction of [0.9, 0.95, 0.98]) {
				const x = para.sb + fraction * (para.width - 2 * para.sb);
				const edge = 0.08 * para.cap * (1 - fraction);
				const ys = verticalCrossings(glyph, x);
				assert.ok(ys.length && Math.abs(Math.min(...ys) - edge) < 1, `${slope} ${weight} ${key} x=${x} expected=${edge} got=${ys}`);
			}
		}
	}
});

test("diagonal seven start serifs follow the sloped top edge", () => {
	for (const slope of ["upright", "italic"]) for (const weight of [120, 420, 920]) {
		for (const body of ["straight", "bend", "curly", "square", "vertical-top", "vertical-bottom"]) {
			for (const serif of ["serifed", "full-serifed"]) {
				const key = `diagonal-top-${body}-${serif}`;
				const para = parameters("straight-neck-serifless", key, slope, weight);
				const glyph = buildGlyphs(para, filter).glyphStore.queryByUnicodeEnsured(0x37);
				for (const fraction of [0.02, 0.05, 0.1, 0.15]) {
					const x = para.sb + fraction * (para.width - 2 * para.sb);
					const edge = para.cap * (1 - 0.06 * fraction);
					const ys = verticalCrossings(glyph, x);
					assert.ok(ys.length && Math.abs(Math.max(...ys) - edge) < 1, `${slope} ${weight} ${key} x=${x} expected=${edge} got=${ys}`);
				}
			}
		}
	}
});

test("straight seven stems have horizontal top terminal cuts", () => {
	for (const slope of ["upright", "italic"]) for (const weight of [120, 420, 920]) {
		const para = parameters("straight-neck-diagonal-bottom-serifless", "diagonal-top-straight-serifless", slope, weight);
		const store = buildGlyphs(para, filter).glyphStore;
		for (const [cp, y] of [[0x37, para.cap]]) {
			const glyph = store.queryByUnicodeEnsured(cp);
			const contours = new Geometry.SimplifyGeometry(glyph.geometry, glyph.gizmo, true).toBezArcs();
			const segments = contours.flatMap(contour => contour.map(arc => [glyph.gizmo.unapply(arc.eval(0)), glyph.gizmo.unapply(arc.eval(1))]));
			assert.ok(segments.some(([a, b]) =>
				Math.abs(a.y - y) < 1 && Math.abs(b.y - y) < 1 &&
				Math.abs(a.x - b.x) > para.stroke * 0.3 &&
				(cp !== 0x37 || Math.min(a.x, b.x) > para.width * 0.4)),
			`${slope} ${weight} U+${cp.toString(16)}`);
		}
	}
});

test("every diagonal-top seven stem reaches the cap height", () => {
	for (const slope of ["upright", "italic"]) for (const weight of [120, 420, 920]) {
		for (const body of ["straight", "bend", "curly", "square", "vertical-top", "vertical-bottom"]) {
			const key = `diagonal-top-${body}-serifless`;
			const para = parameters("straight-neck-serifless", key, slope, weight);
			const glyph = buildGlyphs(para, filter).glyphStore.queryByUnicodeEnsured(0x37);
			const xs = crossings(glyph, para.cap - 1);
			const x = para.width - para.sb - 0.25 * para.stroke;
			assert.ok(xs.some((v, i) => i % 2 === 0 && v < x && xs[i + 1] > x), `${slope} ${weight} ${body} x=${x} top=${xs}`);
		}
	}
});
