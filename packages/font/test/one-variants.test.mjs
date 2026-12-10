import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { buildGlyphs } from "@iosevka/font-glyphs";
import { calculateMetrics } from "@iosevka/font-glyphs/aesthetics";
import * as Geometry from "@iosevka/geometry";
import { AnyCv, MathSansSerif } from "@iosevka/glyph/relation";
import { getParametersT } from "../src/param/index.mjs";
import { glyphPath } from "../src/glyph-svg.mjs";

await Geometry.Init();
const make = await getParametersT({ paramsDir: fileURLToPath(new URL("../../../params", import.meta.url)) });
const filter = {
	blockIsNeeded: id => id === "Digits-One",
	glyphIsNeeded: id => /^(?:one|mathbb\/one)/.test(id),
};
const tops = ["standard", "long", "flat", "flat-falling", "flat-rising", "flat-top", "curved", "long-curved", "grotesk", "low-grotesk", "blunt", "low-blunt", "sharp", "long-sharp", "top-cut", "top-serifless", "legacy", "long-legacy"];
function parameters(one, slope = "upright", weight = 420, spacing = "term", enableCv = false) {
	return make({
		shape: { serifs: "sans", slope, slopeAngle: slope === "italic" ? 10 : 0, spacing, weight, width: 500 },
		menu: { family: "Numeral one", version: "34.9.0", width: 5, slope, weight },
		variants: { design: { one } },
		featureControl: { noCvSs: !enableCv, noLigation: true },
	});
}
function outlineSegments(glyph) {
	const contours = new Geometry.SimplifyGeometry(glyph.geometry, glyph.gizmo, true).toBezArcs();
	return contours.flatMap(contour => contour.map(arc => [glyph.gizmo.unapply(arc.eval(0)), glyph.gizmo.unapply(arc.eval(1))]));
}
function crossings(glyph, value, vertical) {
	const result = [];
	for (const contour of new Geometry.SimplifyGeometry(glyph.geometry, glyph.gizmo, true).toBezArcs()) for (const arc of contour) {
		let a = glyph.gizmo.unapply(arc.eval(0));
		for (let k = 1; k <= 120; k++) {
			const b = glyph.gizmo.unapply(arc.eval(k / 120));
			const [a1, b1] = vertical ? [a.x, b.x] : [a.y, b.y];
			const [a2, b2] = vertical ? [a.y, b.y] : [a.x, b.x];
			if ((a1 <= value && b1 > value) || (b1 <= value && a1 > value)) result.push(a2 + (b2 - a2) * (value - a1) / (b1 - a1));
			a = b;
		}
	}
	return result.sort((a, b) => a - b);
}
function armProfile(glyph, top, metrics) {
	const stem = crossings(glyph, top / 4, false);
	assert.equal(stem.length, 2, `stem=${stem}`);
	const xMin = Math.min(...outlineSegments(glyph).flatMap(([a, b]) => [a.x, b.x]));
	const x = xMin + 0.8 * (stem[0] - xMin);
	const arm = crossings(glyph, x, true);
	const left = crossings(glyph, x - 1, true);
	const right = crossings(glyph, x + 1, true);
	assert.equal(arm.length, 2, `arm=${arm}`);
	assert.equal(left.length, 2, `arm left=${left}`);
	assert.equal(right.length, 2, `arm right=${right}`);
	const slope = (right[0] + right[1] - left[0] - left[1]) / 4;
	const transformedX = 1 + metrics.TanSlope * slope;
	return {
		width: (arm[1] - arm[0]) * Math.hypot(transformedX, slope) /
			(transformedX ** 2 + metrics.Contrast * slope ** 2),
		center: (arm[0] + arm[1]) / 2,
	};
}

test("illustrated one tops and base toggle coexist with existing selectors", () => {
	const para = parameters("standard-base", "upright", 420, "term", true);
	const variants = para.variants.primes.get("one").variants;
	for (const [rank, key] of ["line", "no-base", "base", "no-base-long-top-serif", "base-long-top-serif", "no-base-flat-top-serif", "base-flat-top-serif", "no-base-top-cut", "base-top-cut"].entries())
		assert.equal(variants.get(key).rank, rank + 1, key);
	for (const top of tops) for (const base of ["no-base", "base"])
		assert.ok(variants.has(`${top}-${base}`), `${top}-${base}`);
	const store = buildGlyphs(para, filter).glyphStore;
	const glyph = store.queryByUnicodeEnsured(0x31);
	const cv = AnyCv.query(glyph).filter(gr => gr.tag === para.variants.primes.get("one").tag);
	for (const top of tops) for (const base of ["no-base", "base"]) {
		const key = `${top}-${base}`;
		const relation = cv.find(gr => gr.rank === variants.get(key).rank);
		assert.ok(relation && store.queryByName(relation.get(glyph)), key);
	}
});

test("one tops and base options build connected at representative weights", () => {
	for (const spacing of ["term", "quasi-proportional"]) for (const slope of ["upright", "italic"]) for (const weight of [120, 420, 920]) {
		for (const top of tops) for (const base of ["no-base", "base"]) {
			const key = `${top}-${base}`;
			const store = buildGlyphs(parameters(key, slope, weight, spacing), filter).glyphStore;
			for (const name of ["one.lnum", "one.onum"]) {
				const glyph = store.queryByNameEnsured(name);
				const contours = new Geometry.SimplifyGeometry(glyph.geometry, glyph.gizmo, true).toBezArcs();
				assert.equal(contours.length, 1, `${spacing} ${slope} ${weight} ${key} ${name} contours=${contours.length}`);
				assert.ok(glyphPath(glyph), `${spacing} ${slope} ${weight} ${key} ${name}`);
			}
			if (base === "base") {
				const glyph = store.queryByNameEnsured("one.lnum");
				const sans = store.queryByName(MathSansSerif.get(glyph));
				assert.ok(sans && glyphPath(sans) !== glyphPath(glyph), `${spacing} ${slope} ${weight} ${key} sans`);
			}
		}
	}
});

test("illustrated one top shapes are individually distinguishable", () => {
	for (const slope of ["upright", "italic"]) for (const weight of [120, 420, 920]) {
		const paths = new Map([["one.lnum", new Map()], ["one.onum", new Map()]]);
		for (const top of tops) {
			const store = buildGlyphs(parameters(`${top}-base`, slope, weight), filter).glyphStore;
			for (const [name, seen] of paths) {
				const path = glyphPath(store.queryByNameEnsured(name));
				assert.ok(!seen.has(path), `${slope} ${weight} ${name} ${top} matches ${seen.get(path)}`);
				seen.set(path, top);
			}
		}
	}
});

test("one arms match the legacy serif weights at their respective angles", () => {
	for (const spacing of ["term", "quasi-proportional"]) for (const slope of ["upright", "italic"]) for (const weight of [120, 420, 920]) {
		const para = parameters("standard-base", slope, weight, spacing, true);
		const metrics = calculateMetrics(para);
		const store = buildGlyphs(para, filter).glyphStore;
		for (const figure of ["lnum", "onum"]) {
			const glyph = name => store.queryByNameEnsured(`one.${figure}.${name}`);
			const top = Math.max(...outlineSegments(glyph("topSeriflessNoBase")).flatMap(([a, b]) => [a.y, b.y]));
			const reference = armProfile(glyph("noBase"), top, metrics).width;
			const flat = armProfile(glyph("flatNoBase"), top, metrics).width;
			for (const name of ["standard", "long", "sharp", "longSharp", "flatFalling", "flatRising"]) {
				const armGlyph = glyph(`${name}NoBase`);
				const armTop = Math.max(...outlineSegments(armGlyph).flatMap(([a, b]) => [a.y, b.y]));
				assert.ok(armTop <= top + 0.05, `${spacing} ${slope} ${weight} ${figure} ${name} exceeds top`);
				const profile = armProfile(armGlyph, top, metrics);
				const ratio = profile.width / (name.startsWith("flat") ? flat : reference);
				const label = `${spacing} ${slope} ${weight} ${figure} ${name}: ${ratio}`;
				if (name === "long" || name === "longSharp") {
					assert.ok(ratio >= (weight === 120 ? 1.15 : 0.97) && ratio <= (weight === 120 ? 1.25 : 1.2), label);
				} else {
					assert.ok(Math.abs(ratio - 1) < 0.04, label);
				}
			}
		}
	}
});

test("standard and long one arms meet cap height without a vertical stub", () => {
	for (const slope of ["upright", "italic"]) for (const weight of [120, 420, 920]) {
		const para = parameters("standard-base", slope, weight);
		const store = buildGlyphs(para, filter).glyphStore;
		for (const top of ["standard", "long"]) {
			const glyph = store.queryByNameEnsured(`one.lnum.${top}NoBase`);
			const arcs = new Geometry.SimplifyGeometry(glyph.geometry, glyph.gizmo, true).toBezArcs().flat();
			const points = arcs.flatMap(arc =>
				[arc.a, arc.b, arc.c, arc.d].map(point => glyph.gizmo.unapply(point)),
			);
			const topY = Math.max(...points.map(point => point.y));
			assert.ok(Math.abs(topY - para.cap) < 0.05, `${slope} ${weight} ${top}: top=${topY}`);
			for (const arc of arcs) {
				const curve = [arc.a, arc.b, arc.c, arc.d].map(point => glyph.gizmo.unapply(point));
				const xs = curve.map(point => point.x);
				const ys = curve.map(point => point.y);
				const height = Math.max(...ys) - Math.min(...ys);
				const isVerticalCapStub = Math.max(...ys) >= para.cap - 0.05 &&
					para.cap - Math.min(...ys) < 0.2 * para.stroke &&
					height > 0.5 &&
					Math.max(...xs) - Math.min(...xs) < 0.05;
				assert.ok(!isVerticalCapStub, `${slope} ${weight} ${top}: ${curve}`);
			}
		}
	}
});

test("rising flat one arms sit below the standard arms", () => {
	for (const slope of ["upright", "italic"]) for (const weight of [120, 420, 920]) {
		const para = parameters("standard-base", slope, weight, "term", true);
		const metrics = calculateMetrics(para);
		const store = buildGlyphs(para, filter).glyphStore;
		for (const figure of ["lnum", "onum"]) {
			const standard = store.queryByNameEnsured(`one.${figure}.standardNoBase`);
			const rising = store.queryByNameEnsured(`one.${figure}.flatRisingNoBase`);
			const top = Math.max(...outlineSegments(standard).flatMap(([a, b]) => [a.y, b.y]));
			const standardY = armProfile(standard, top, metrics).center;
			const risingY = armProfile(rising, top, metrics).center;
			assert.ok(standardY - risingY > 0.04 * top, `${slope} ${weight} ${figure}: ${standardY}, ${risingY}`);
		}
	}
});

test("curved one arms remain strokes instead of thick wedges", () => {
	for (const slope of ["upright", "italic"]) for (const weight of [120, 420, 920]) {
		for (const top of ["curved", "long-curved"]) {
			const para = parameters(`${top}-no-base`, slope, weight);
			const glyph = buildGlyphs(para, filter).glyphStore.queryByNameEnsured("one.lnum");
			const stem = crossings(glyph, 0.25 * para.cap, false);
			const xMin = Math.min(...outlineSegments(glyph).flatMap(([a, b]) => [a.x, b.x]));
			const arm = crossings(glyph, xMin + 0.8 * (stem[0] - xMin), true);
			assert.equal(arm.length, 2, `${slope} ${weight} ${top} arm=${arm}`);
			assert.ok(arm[1] - arm[0] < 2 * para.stroke, `${slope} ${weight} ${top} stroke=${para.stroke} arm=${arm}`);
		}
	}
});

test("blunt noses grow with weight and low blunt lowers the nose", () => {
	for (const slope of ["upright", "italic"]) for (const weight of [120, 420, 920]) {
		const noses = [];
		const profiles = [];
		for (const top of ["blunt", "low-blunt"]) {
			const para = parameters(`${top}-no-base`, slope, weight);
			const glyph = buildGlyphs(para, filter).glyphStore.queryByNameEnsured("one.lnum");
			const stem = crossings(glyph, 0.25 * para.cap, false);
			const nose = outlineSegments(glyph).find(([a, b]) =>
				Math.abs(a.x - b.x) < 0.1 && a.x < stem[0] - 1 &&
				Math.abs(Math.abs(a.y - b.y) - 0.25 * para.stroke) < 0.5);
			assert.ok(nose, `${slope} ${weight} ${top}`);
			noses.push(Math.min(nose[0].y, nose[1].y));
			profiles.push(crossings(glyph, (nose[0].x + stem[0]) / 2, true));
		}
		const para = parameters("blunt-no-base", slope, weight);
		assert.ok(Math.abs(noses[0] - noses[1] - 0.15 * para.cap) < 0.5, `${slope} ${weight} noses=${noses}`);
		assert.equal(profiles[0].length, 2, `${slope} ${weight} blunt=${profiles[0]}`);
		assert.equal(profiles[1].length, 2, `${slope} ${weight} low-blunt=${profiles[1]}`);
		for (let i = 0; i < 2; i++)
			assert.ok(Math.abs(profiles[0][i] - profiles[1][i] - 0.15 * para.cap) < 0.5, `${slope} ${weight} profiles=${profiles}`);
	}
});

test("flat and legacy selections retain the existing outlines", () => {
	for (const slope of ["upright", "italic"]) for (const weight of [120, 420, 920]) {
		const store = buildGlyphs(parameters("standard-base", slope, weight, "term", true), filter).glyphStore;
		for (const [current, original] of [["flatBase", "baseFlatTopSerif"], ["flatNoBase", "noBaseFlatTopSerif"], ["legacyBase", "base"], ["legacyNoBase", "noBase"], ["longLegacyBase", "baseLongTopSerif"], ["longLegacyNoBase", "noBaseLongTopSerif"]]) {
			for (const figure of ["lnum", "onum"])
				assert.equal(glyphPath(store.queryByNameEnsured(`one.${figure}.${current}`)), glyphPath(store.queryByNameEnsured(`one.${figure}.${original}`)), `${slope} ${weight} ${figure} ${current}`);
		}
	}
});
