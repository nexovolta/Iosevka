import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { buildGlyphs } from "@iosevka/font-glyphs";
import * as Geometry from "@iosevka/geometry";
import { getParametersT } from "../../../packages/font/src/param/index.mjs";

const paramsDir = fileURLToPath(new URL("../../../params", import.meta.url));
const blocks = new Set([
	"Letter-Cyrillic-Iotated",
	"Letter-Cyrillic-Yu",
	"Letter-Latin-Lower-I",
	"Letter-Latin-U",
	"Mark-Above",
]);
const filter = {
	blockIsNeeded: (id) => blocks.has(id),
	glyphIsNeeded: (id) =>
		/^(?:latn\/(?:ie|oi|ou|eIotated)|cyrl\/revyu|(?:ie|oi)\/i|tittleAbove|dotAbove)/.test(id),
};

function crossings(glyph, y) {
	const contours = new Geometry.SimplifyGeometry(glyph.geometry, glyph.gizmo, true).toBezArcs();
	const xs = [];
	for (const contour of contours) {
		const points = contour.flatMap((arc) =>
			Array.from({ length: 64 }, (_, i) => glyph.gizmo.unapply(arc.eval(i / 64))),
		);
		for (let i = 0; i < points.length; i++) {
			const a = points[i];
			const b = points[(i + 1) % points.length];
			if ((a.y > y) !== (b.y > y))
				xs.push(a.x + ((b.x - a.x) * (y - a.y)) / (b.y - a.y));
		}
	}
	return xs.sort((a, b) => a - b);
}

function parameters(make, { spacing = "normal", width = 500, weight = 400, slope = "upright", i = "serifed" } = {}) {
	return make({
		shape: { serifs: "sans", spacing, weight, width, slope, slopeAngle: slope === "italic" ? 9.4 : 0 },
		menu: { family: "Teaching alphabet test", version: "34.9.0", width: 5, slope, weight },
		featureControl: { noCvSs: true, noLigation: true },
		variants: { design: { i } },
	});
}

test("monospace IE and OI use the reference bowl packing and compact base serifs", async () => {
	await Geometry.Init();
	const make = await getParametersT({ paramsDir });
	for (const spacing of ["normal", "term"])
		for (const width of [400, 500, 600])
			for (const slope of ["upright", "italic"])
				for (const weight of [120, 400, 900]) {
					const para = parameters(make, { spacing, width, slope, weight });
					const store = buildGlyphs(para, filter).glyphStore;
					const slice = (name, y) => crossings(store.queryByNameEnsured(name), y);
					const y = 0.8 * para.xHeight;
					const ie = slice("latn/ie/base", y).slice(-4);
					const iotatedE = slice("latn/eIotated", y).slice(-4);
					const oi = slice("latn/oi/base", y).slice(0, 4);
					const revYu = slice("cyrl/revyu", y).slice(0, 4);
					const label = `${spacing} ${width} ${slope} ${weight}`;
					for (const [actual, reference] of [[ie, iotatedE], [oi, revYu]]) {
						assert.equal(actual.length, 4, label);
						assert.equal(reference.length, 4, label);
						assert.ok(Math.abs((actual[3] - actual[0]) - (reference[3] - reference[0])) < 2, label);
						assert.ok(Math.abs((actual[2] - actual[1]) - (reference[2] - reference[1])) < 2, label);
					}
					for (const name of ["ie/i", "oi/i"]) {
						const base = slice(name, 5);
						assert.equal(base.length, 2, `${label} ${name}`);
						assert.ok(base[1] - base[0] <= width / 3, `${label} ${name}: base exceeds one third`);
					}
				}
});

test("OI removes top serifs while retaining a selected bottom serif", async () => {
	await Geometry.Init();
	const make = await getParametersT({ paramsDir });
	for (const i of ["top-right-base-serifed", "top-center-serifed-plain-bottom"]) {
		const para = parameters(make, { i });
		const store = buildGlyphs(para, filter).glyphStore;
		const glyph = store.queryByNameEnsured("oi/i");
		const top = crossings(glyph, 0.98 * para.xHeight);
		const stem = crossings(glyph, 0.5 * para.xHeight);
		assert.ok(Math.abs(top.at(-1) - stem.at(-1)) < 1, `${i}: top serif remains`);
		if (i === "top-right-base-serifed") {
			const base = crossings(glyph, 5);
			assert.ok(base.at(-1) - base[0] > 1.5 * (stem.at(-1) - stem[0]), "bottom serif missing");
		}
	}
});

test("compound tails keep their stem width and OI omits double tails at the top", async () => {
	await Geometry.Init();
	const make = await getParametersT({ paramsDir });
	const tails = [
		"tailed-serifed",
		"serifed-flat-tailed",
		"serifed-semi-tailed",
		"serifed-diagonal-tailed",
		"plain-top-bottom-diagonal-cut",
		"double-tailed",
		"double-flat-tailed",
		"double-semi-tailed",
		"double-diagonal-tailed",
		"top-flat-tailed-bottom-tailed",
	];
	for (const width of [400, 500, 600])
	for (const slope of ["upright", "italic"])
		for (const weight of [120, 400, 900]) {
			const refPara = parameters(make, { width, slope, weight, i: "serifless" });
			const reference = buildGlyphs(refPara, filter).glyphStore;
			const expectedStem = crossings(reference.queryByNameEnsured("ie/i"), 0.6 * refPara.xHeight);
			for (const i of tails) {
				const para = parameters(make, { width, slope, weight, i });
				const store = buildGlyphs(para, filter).glyphStore;
				for (const name of ["ie/i", "oi/i"]) {
					const stem = crossings(store.queryByNameEnsured(name), 0.6 * para.xHeight);
					assert.equal(stem.length, 2, `${width} ${slope} ${weight} ${i} ${name}`);
					assert.ok(Math.abs((stem[1] - stem[0]) - (expectedStem[1] - expectedStem[0])) < 1,
						`${width} ${slope} ${weight} ${i} ${name}: stem width changed`);
				}
				if (i.startsWith("double-") || i === "top-flat-tailed-bottom-tailed") {
					const oi = store.queryByNameEnsured("oi/i");
					const stem = crossings(oi, 0.5 * para.xHeight);
					const upper = crossings(oi, 0.75 * para.xHeight);
					assert.equal(upper.length, 2, `${width} ${slope} ${weight} ${i}: disconnected top`);
					assert.ok(Math.abs(upper[0] - stem[0]) < 1 && Math.abs(upper[1] - stem[1]) < 1,
						`${width} ${slope} ${weight} ${i}: OI still has a top tail`);
					const ieBase = crossings(store.queryByNameEnsured("ie/i"), 5);
					const oiBase = crossings(oi, 5);
					assert.ok(ieBase.length >= 2 && oiBase.length >= 2, `${width} ${slope} ${weight} ${i}: missing bottom tail`);
					assert.ok(Math.abs((ieBase.at(-1) - ieBase[0]) - (oiBase.at(-1) - oiBase[0])) < 1,
						`${width} ${slope} ${weight} ${i}: bottom tail changed`);
				}
			}
		}
	const para = parameters(make, { i: "double-tailed" });
	const store = buildGlyphs(para, filter).glyphStore;
	const ie = store.queryByNameEnsured("ie/i");
	const stem = crossings(ie, 0.5 * para.xHeight);
	const top = crossings(ie, 0.895 * para.xHeight);
	assert.ok(top[0] < stem[0] - 20, "IE should retain its top tail");

});

test("compound tails remain compact with allowance for heavy strokes", async () => {
	await Geometry.Init();
	const make = await getParametersT({ paramsDir });
	for (const width of [400, 500, 600])
		for (const slope of ["upright", "italic"])
			for (const weight of [120, 400, 900])
				for (const i of ["tailed-serifed", "serifed-flat-tailed", "serifed-semi-tailed", "serifed-diagonal-tailed", "plain-top-bottom-diagonal-cut"]) {
					const para = parameters(make, { width, slope, weight, i });
					const tail = buildGlyphs(para, filter).glyphStore.queryByNameEnsured("ie/i");
					const points = new Geometry.SimplifyGeometry(tail.geometry, tail.gizmo, true).toBezArcs().flat()
						.flatMap((arc) => Array.from({ length: 64 }, (_, i) => tail.gizmo.unapply(arc.eval(i / 64))))
						.filter((point) => point.y < 0.35 * para.xHeight);
					const span = Math.max(...points.map((p) => p.x)) - Math.min(...points.map((p) => p.x));
					const stem = crossings(tail, 0.6 * para.xHeight);
					const limit = Math.max(width / 3 + width / 10, 1.95 * (stem[1] - stem[0]));
					assert.ok(span <= limit, `${width} ${slope} ${weight} ${i}: ${span} exceeds ${limit}`);
				}
});

test("monospace OU grows darker with weight without closing its counters", async () => {
	await Geometry.Init();
	const make = await getParametersT({ paramsDir });
	for (const width of [400, 500, 600])
		for (const slope of ["upright", "italic"]) {
			const strokes = [];
			for (const weight of [400, 700, 900]) {
				const para = parameters(make, { width, slope, weight });
				const store = buildGlyphs(para, filter).glyphStore;
				const xs = crossings(store.queryByNameEnsured("latn/ou"), para.xHeight / 2);
				const label = `${width} ${slope} ${weight}`;
				assert.equal(xs.length, 8, label);
				assert.ok(xs[2] - xs[1] > 0.04 * width, `${label}: closed O counter`);
				assert.ok(xs[6] - xs[5] > 0.04 * width, `${label}: closed U counter`);
				strokes.push(xs[1] - xs[0]);
			}
			assert.ok(strokes[1] > 1.05 * strokes[0], `${width} ${slope}: bold is not darker than regular`);
			assert.ok(strokes[2] > strokes[1], `${width} ${slope}: heavy is not darker than bold`);
		}
});
