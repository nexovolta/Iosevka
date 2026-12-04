import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import * as Toml from "@iarna/toml";
import { buildGlyphs } from "@iosevka/font-glyphs";
import * as Geometry from "@iosevka/geometry";
import { AnyCv } from "@iosevka/glyph/relation";
import { getParametersT } from "../../../packages/font/src/param/index.mjs";
import { parse } from "../../../packages/param/src/variant.mjs";

function crossings(glyph, y) {
	const contours = new Geometry.SimplifyGeometry(glyph.geometry, glyph.gizmo, true).toBezArcs();
	const xs = [];
	for (const arc of contours.flat()) {
		let a = glyph.gizmo.unapply(arc.eval(0));
		for (let i = 1; i <= 128; i++) {
			const b = glyph.gizmo.unapply(arc.eval(i / 128));
			if ((a.y - y) * (b.y - y) < 0)
				xs.push(a.x + (b.x - a.x) * (y - a.y) / (b.y - a.y));
			a = b;
		}
	}
	return xs.sort((a, b) => a - b);
}

function assertFlatTail(glyph, label, ensureLongTail) {
	const contours = new Geometry.SimplifyGeometry(glyph.geometry, glyph.gizmo, true).toBezArcs();
	const paths = contours.map(contour => contour.map(arc =>
		[arc.a, arc.b, arc.c, arc.d].map(point => glyph.gizmo.unapply(point))));
	const arcs = paths.flat();
	const epsilon = 0.05;
	for (const curve of arcs) for (const point of curve)
		assert.ok(point.y >= -epsilon, `${label}: outline extends below the baseline`);

	const terminals = arcs.filter(([a, , , d]) =>
		Math.abs(a.x - d.x) < epsilon && Math.min(a.y, d.y) > -epsilon
		&& Math.abs(Math.min(a.y, d.y)) < epsilon && Math.abs(a.y - d.y) > 5);
	assert.ok(terminals.length, `${label}: missing vertical flat-tail terminal`);
	const terminal = terminals.reduce((a, b) => a[0].x > b[0].x ? a : b);
	const xEnd = terminal[0].x;
	const height = Math.max(terminal[0].y, terminal[3].y);
	const rightmost = crossings(glyph, height * 0.1).at(-1);
	assert.ok(Math.abs(xEnd - rightmost) < 0.5, `${label}: tail terminal is not at the right edge`);
	for (const y of [0, height]) {
		const edge = arcs.find(([a, , , d]) =>
			Math.abs(a.y - y) < epsilon && Math.abs(d.y - y) < epsilon
			&& Math.abs(Math.max(a.x, d.x) - xEnd) < epsilon
			&& Math.abs(a.x - d.x) > 1);
		assert.ok(edge, `${label}: missing horizontal tail edge at y=${y}`);
		if (ensureLongTail && y === 0)
			assert.ok(Math.abs(edge[0].x - edge[3].x) > (xEnd - crossings(glyph, height * 0.1)[0]) * 0.1,
				`${label}: light-weight flat tail is too short`);
		const join = edge[0].x < edge[3].x ? edge[0] : edge[3];
		const neighbors = arcs.filter(curve => curve !== edge && curve !== terminal &&
			[curve[0], curve[3]].some(point => Math.hypot(point.x - join.x, point.y - join.y) < epsilon));
		assert.ok(neighbors.length, `${label}: disconnected rounded bend`);
		assert.ok(neighbors.some(curve => {
			const start = Math.hypot(curve[0].x - join.x, curve[0].y - join.y) < epsilon;
			const a = start ? curve[0] : curve[3];
			const b = start ? curve[1] : curve[2];
			return Math.abs(b.y - a.y) < Math.hypot(b.x - a.x, b.y - a.y) * 0.1;
		}), `${label}: kink where the rounded bend meets the horizontal tail`);
	}
}

test("cursive k choices preserve earlier ranks and exclude incompatible tails", () => {
	const text = readFileSync(new URL("../../../params/variants.toml", import.meta.url), "utf8");
	const config = Toml.parse(text);
	const primes = parse(config).primes;
	const baseline = Toml.parse(text);
	delete baseline.prime.k.overflowTagOrder;
	delete baseline.prime.k["variants-extra-buildup"].stages.body.cursive;
	delete baseline.prime.k["variants-extra-buildup"].stages.body["cursive-flat"];
	for (const [key, prime] of parse(baseline).primes) {
		const current = primes.get(key);
		assert.equal(current.tag, prime.tag, `${key}: existing feature tag changed`);
		for (const [name, old] of prime.variants) {
			const now = current.variants.get(name);
			assert.ok(now, `${key}.${name}: existing variant disappeared`);
			assert.equal(now.tag, old.tag, `${key}.${name}: existing variant feature changed`);
			assert.equal(now.rank, old.rank, `${key}.${name}: existing variant rank changed`);
			assert.deepEqual(now.selector, old.selector, `${key}.${name}: existing selector changed`);
		}
	}
	const variants = primes.get("k").variants;
	assert.equal(variants.get("cursive-serifless").rank, 109);
	assert.equal(variants.get("rounded-connected-serifless").rank, 171);
	for (const [bowl, glyphBowl] of [["cursive", "cursive"], ["cursive-flat", "cursiveFlat"]]) {
		for (const leg of ["straight", "curly", "open", "broken", "rounded"]) {
			for (const ascender of ["serifless", "top-left-serifed", "serifed"]) {
				const name = `${bowl}-${leg}-plain-${ascender}`;
				assert.ok(variants.has(name), name);
				const suffix = ascender === "serifless" ? "Serifless" : ascender === "serifed" ? "Serifed" : "TopLeftSerifed";
				const legName = leg[0].toUpperCase() + leg.slice(1);
				assert.equal(variants.get(name).selector.k, `${glyphBowl}${legName}Plain${suffix}`);
				assert.ok(variants.has(`${bowl}-${leg}-bottom-right-serifed-${ascender}`));
				assert.equal(variants.has(`${bowl}-${leg}-flat-tailed-${ascender}`), leg !== "rounded");
			}
		}
		assert.ok(variants.has(`${bowl}-diagonal-tailed-plain-serifless`));
		assert.equal(variants.has(`${bowl}-diagonal-tailed-bottom-right-serifed-serifless`), false);
		assert.equal(variants.has(`${bowl}-diagonal-tailed-flat-tailed-serifless`), false);
	}
});

test("broken cursive bowls keep their counters at weight extremes", async () => {
	await Geometry.Init();
	const make = await getParametersT({ paramsDir: fileURLToPath(new URL("../../../params", import.meta.url)) });
	const names = ["cursive", "cursiveFlat"].flatMap(bowl =>
		["Plain", "FlatTailed", "BottomRightSerifed"].map(tail => `k.${bowl}Broken${tail}Serifless`));
	for (const [slope, weight] of [["upright", 120], ["italic", 900]]) {
		const para = make({
			shape: { serifs: "sans", spacing: "normal", weight, width: 500, slope, slopeAngle: slope === "italic" ? 9.4 : 0 },
			menu: { family: "Cursive k test", version: "34.9.0", width: 5, slope, weight },
			featureControl: { noCvSs: true, noLigation: true },
		});
		const { glyphStore: store } = buildGlyphs(para, {
			blockIsNeeded: id => id === "Letter-Latin-K",
			glyphIsNeeded: name => names.includes(name),
		});
		for (const name of names) {
			const glyph = store.queryByNameEnsured(name);
			const contours = new Geometry.SimplifyGeometry(glyph.geometry, glyph.gizmo, true).toBezArcs();
			assert.equal(contours.length, 2, `${slope} ${weight}: ${name} has a closed counter or seam`);
		}
	}
});

test("cursive k choices propagate through primary and overflow OpenType features", async () => {
	await Geometry.Init();
	const make = await getParametersT({ paramsDir: fileURLToPath(new URL("../../../params", import.meta.url)) });
	const para = make({
		shape: { serifs: "sans", spacing: "normal", weight: 400, width: 500, slope: "upright", slopeAngle: 0 },
		menu: { family: "Cursive k test", version: "34.9.0", width: 5, slope: "upright", weight: 400 },
		featureControl: { noCvSs: false, noLigation: true },
	});
	const glyphNames = ["k", "kHookTop", "kDescender"];
	const { glyphStore: store } = buildGlyphs(para, {
		blockIsNeeded: id => id === "Letter-Latin-K",
		glyphIsNeeded: name => glyphNames.some(prefix => name === prefix || name.startsWith(`${prefix}.`)),
	});
	for (const name of ["cursive-straight-plain-serifless", "cursive-rounded-plain-serifless", "cursive-flat-rounded-bottom-right-serifed-serifed"]) {
		const variant = para.variants.primes.get("k").variants.get(name);
		assert.ok(variant, name);
		for (const glyphName of glyphNames) {
			const glyph = store.queryByNameEnsured(glyphName);
			const relation = AnyCv.query(glyph).find(cv => cv.tag === variant.tag && cv.rank === variant.rank);
			assert.ok(relation, `${glyphName} ${name}: missing CV relation`);
			assert.equal(relation.get(glyph), `${glyphName}.${variant.selector[glyphName]}`);
			assert.ok(store.queryByNameEnsured(relation.get(glyph)).geometry.toBezArcs().length);
		}
	}
});

test("cursive k straight legs and open bowls follow R across weights and slopes", async () => {
	await Geometry.Init();
	const make = await getParametersT({ paramsDir: fileURLToPath(new URL("../../../params", import.meta.url)) });
	const brokenNames = ["cursive", "cursiveFlat"].flatMap(bowl =>
		["Plain", "FlatTailed", "BottomRightSerifed"].flatMap(tail =>
			["Serifless", "TopLeftSerifed", "Serifed"].map(serifs => `k.${bowl}Broken${tail}${serifs}`)));
	const flatTailNames = ["cursive", "cursiveFlat"].flatMap(bowl =>
		["Straight", "Curly", "Open", "Broken"].flatMap(leg =>
			["Serifless", "TopLeftSerifed", "Serifed"].map(serifs => `k.${bowl}${leg}FlatTailed${serifs}`)));
	const roundedNames = ["cursive", "cursiveFlat"].flatMap(bowl =>
		["Plain", "BottomRightSerifed"].flatMap(tail =>
			["Serifless", "TopLeftSerifed", "Serifed"].map(serifs => `k.${bowl}Rounded${tail}${serifs}`)));
	const attachedNames = ["kDescender", "kPalatalHook"].flatMap(prefix =>
		["cursive", "cursiveFlat"].flatMap(bowl =>
			["RoundedPlain", "RoundedBottomRightSerifed", "StraightFlatTailed", "DiagonalTailedPlain"]
				.map(leg => `${prefix}.${bowl}${leg}Serifless`)));
	const names = [
		"k.cursiveStraightPlainSerifless",
		"k.cursiveOpenPlainSerifless",
		"k.cursiveFlatStraightPlainSerifless",
		"smcpR.straightSerifless",
		"k.cursiveBrokenPlainSerifless",
		"k.cursiveFlatBrokenPlainSerifless",
		...brokenNames,
		...flatTailNames,
		...roundedNames,
		...attachedNames,
	];
	for (const slope of ["upright", "italic"]) for (const weight of [260, 530, 930]) {
		const para = make({
			shape: { serifs: "sans", spacing: "term", weight, width: 586, slope, slopeAngle: slope === "italic" ? 10 : 0 },
			menu: { family: "Cursive k test", version: "34.9.0", width: 5, slope, weight },
			featureControl: { noCvSs: true, noLigation: true },
			metricOverride: { xHeight: 518, cap: 693, ascender: 732, descender: -186, sb: weight === 260 ? 82 : weight === 530 ? 72 : 60, archDepth: 192, smallArchDepth: 256 },
		});
		const { glyphStore: store } = buildGlyphs(para, {
			blockIsNeeded: id => ["Letter-Latin-K", "Letter-Latin-Upper-R"].includes(id),
			glyphIsNeeded: name => names.includes(name),
		});
		const glyphs = names.map(name => store.queryByNameEnsured(name));
		const label = `${slope} ${weight}`;
		for (const glyph of [glyphs[0], glyphs[2]]) {
			const contours = new Geometry.SimplifyGeometry(glyph.geometry, glyph.gizmo, true).toBezArcs();
			const baselineEdges = contours.flat().filter(arc => {
				const a = glyph.gizmo.unapply(arc.a);
				const b = glyph.gizmo.unapply(arc.d);
				return Math.abs(a.y) < 0.02 && Math.abs(b.y) < 0.02 && Math.abs(a.x - b.x) > 1;
			});
			assert.ok(baselineEdges.length >= 2, `${label}: straight leg lacks a flat baseline terminal`);
		}
		for (const ratio of [0.07, 0.15]) {
			const slices = glyphs.slice(2, 4).map(glyph => crossings(glyph, para.xHeight * ratio));
			assert.ok(slices.every(slice => slice.length >= 4), `${label}: missing diagonal`);
			const widths = slices.map(slice => slice.at(-1) - slice.at(-2));
			assert.ok(widths[0] / widths[1] < 1.35, `${label}: diagonal is too heavy relative to R`);
		}
		for (const ratio of [0.72, 0.85, 0.95]) {
			const [closed, open] = glyphs.slice(0, 2).map(glyph => crossings(glyph, para.xHeight * ratio));
			assert.ok(closed.length >= 2 && open.length >= 2, `${label}: missing upper bowl`);
			assert.ok(Math.abs(closed.at(-1) - open.at(-1)) < 0.5, `${label}: open bowl shoulder changed`);
		}
		for (const [straight, broken] of [[glyphs[0], glyphs[4]], [glyphs[2], glyphs[5]]]) {
			const straightEdge = crossings(straight, para.xHeight * 0.75).at(-1);
			const brokenEdge = crossings(broken, para.xHeight * 0.75).at(-1);
			assert.ok(brokenEdge > straightEdge + 5, `${label}: broken bowl was not enlarged`);
			assert.ok(brokenEdge < straightEdge + para.width * 0.13, `${label}: broken bowl extends too far`);
			const contours = new Geometry.SimplifyGeometry(broken.geometry, broken.gizmo, true).toBezArcs();
			assert.equal(contours.length, 2, `${label}: broken bowl must retain one connected outline and counter`);
		}
		for (const name of brokenNames) {
			const glyph = store.queryByNameEnsured(name);
			const contours = new Geometry.SimplifyGeometry(glyph.geometry, glyph.gizmo, true).toBezArcs();
			assert.equal(contours.length, 2, `${label}: ${name} has a seam or a closed counter`);
		}
		for (const name of flatTailNames) {
			const glyph = store.queryByNameEnsured(name);
			assertFlatTail(glyph, `${label}: ${name}`, weight === 260);
			if (weight === 260)
				assert.ok(crossings(glyph, para.xHeight * 0.15).at(-1) > crossings(glyph, para.xHeight * 0.25).at(-1) + 5,
					`${label}: ${name} lacks a diagonal before the flat tail`);
		}
		for (const bowl of ["cursive", "cursiveFlat"]) for (const ascender of ["Serifless", "TopLeftSerifed", "Serifed"]) {
			const plain = store.queryByNameEnsured(`k.${bowl}RoundedPlain${ascender}`);
			const serifed = store.queryByNameEnsured(`k.${bowl}RoundedBottomRightSerifed${ascender}`);
			const y = para.xHeight * 0.025;
			assert.ok(crossings(serifed, y).at(-1) > crossings(plain, y).at(-1) + 1,
				`${label}: rounded leg lacks its bottom-right serif`);
		}
		for (const name of attachedNames) {
			const glyph = store.queryByNameEnsured(name);
			const contours = new Geometry.SimplifyGeometry(glyph.geometry, glyph.gizmo, true).toBezArcs();
			assert.equal(contours.length, 2, `${label}: ${name} has a seam or a closed counter`);
			assert.ok(contours.flat().some(arc => glyph.gizmo.unapply(arc.a).y < -20),
				`${label}: ${name} is missing its descender`);
		}
	}
});
