import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { buildGlyphs } from "@iosevka/font-glyphs";
import * as Geometry from "@iosevka/geometry";

import { getParametersT } from "../../font/src/param/index.mjs";

const paramsDir = fileURLToPath(new URL("../../../params", import.meta.url));

const terminals = ["Rounded", "Serifed", "InwardSerifed", "FlatHook", "CornerHook", "VerticalCut", "DiagonalCut"];
const names = ["S", "s", "smcpS", "revS", "revs", "cyrl/Dzwe", "cyrl/dzwe"];

function leftBowlEdges(glyph, contours, y) {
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

test("narrow heavy italic phonetic S builds a straight neck", async () => {
	await Geometry.Init();
	const make = await getParametersT({ paramsDir });
	const para = make({
		shape: { serifs: "sans", spacing: "term", weight: 795, width: 586, slope: "italic", slopeAngle: 10 },
		menu: { family: "Straight neck test", version: "34.9.0", width: 5, slope: "italic", weight: 600 },
		featureControl: { noCvSs: true, noLigation: true },
		metricOverride: {
			xHeight: 518, cap: 693, ascender: 732, descender: -186, sb: 64,
			contrast: "blend(weight, [260, 1.044], [530, 1.093], [930, 1.102])",
			archDepth: 192, smallArchDepth: 256, essRatio: 1.12,
		},
	});
	para.width = 511;
	para.stroke = 130.12625130088094;
	const names = terminals.map(top => `s/phoneticRight.straightNeckTop${top}BottomRounded`);
	const { glyphStore } = buildGlyphs(para, {
		blockIsNeeded: id => ["Letter-Latin-S", "Mark-Above", "Mark-Below", "Mark-Overlay", "Mark-Horn-And-Angle"].includes(id),
		glyphIsNeeded: glyph => names.includes(glyph),
	});
	for (const name of names) {
		const glyph = glyphStore.queryByNameEnsured(name);
		const contours = new Geometry.SimplifyGeometry(glyph.geometry, glyph.gizmo, true).toBezArcs();
		assert.ok(contours.length, `${name}: empty`);
		for (const contour of contours) for (let i = 0; i < contour.length; i++) {
			const a = contour[i].d, b = contour[(i + 1) % contour.length].a;
			assert.ok([a.x, a.y, b.x, b.y].every(Number.isFinite), name);
			assert.ok(Math.hypot(a.x - b.x, a.y - b.y) < 0.02, `${name}: open contour`);
		}
		const diagonals = contours.flatMap(contour => contour.flatMap(arc => {
			const a = glyph.gizmo.unapply(arc.a), b = glyph.gizmo.unapply(arc.d);
			const m = glyph.gizmo.unapply(arc.eval(0.5));
			const dx = b.x - a.x, dy = b.y - a.y, length = Math.hypot(dx, dy);
			return dx * dy < 0 && Math.abs(dy) > 0.15 * para.xHeight &&
				Math.abs((m.x - a.x) * dy - (m.y - a.y) * dx) / length < 0.01 ? [{ dx, dy, length }] : [];
		}));
		assert.ok(diagonals.some((a, i) => diagonals.slice(i + 1).some(b =>
			Math.abs(a.dx * b.dy - a.dy * b.dx) / (a.length * b.length) < 0.001
		)), `${name}: missing parallel diagonal edges`);
	}
});

test("straight-neck S forms retain straight diagonals for independent terminal combinations", async () => {
	await Geometry.Init();
	const make = await getParametersT({ paramsDir });
	for (const slope of ["upright", "italic"]) for (const weight of [120, 400, 900]) {
		const para = make({
			shape: { serifs: "sans", spacing: "normal", weight, width: 500, slope, slopeAngle: slope === "italic" ? 9.4 : 0 },
			menu: { family: "Straight neck test", version: "34.9.0", width: 5, slope, weight },
			featureControl: { noCvSs: true, noLigation: true },
			variants: { design: { "capital-s": "straight-neck", s: "straight-neck" } },
		});

		const { glyphStore: store } = buildGlyphs(para, {
			blockIsNeeded: id => ["Letter-Latin-S", "Mark-Above", "Mark-Below", "Mark-Overlay", "Mark-Horn-And-Angle"].includes(id),
			glyphIsNeeded: () => true,
		});
		for (const top of terminals) for (const bottom of terminals) for (const name of names) {
			const suffix = `straightNeckTop${top}Bottom${bottom}`;
			const label = `${slope} ${weight} ${name}.${suffix}`;
			const g = store.queryByNameEnsured(`${name}.${suffix}`);
			const contours = new Geometry.SimplifyGeometry(g.geometry, g.gizmo, true).toBezArcs();
			assert.ok(contours.length, `${label}: empty`);
			const ys = contours.flatMap(contour => contour.map(arc => g.gizmo.unapply(arc.a).y));
			const bottomY = Math.min(...ys), height = Math.max(...ys) - bottomY;
			const straight = contours.flatMap(contour => contour.flatMap(arc => {
				const a = g.gizmo.unapply(arc.a);
				const b = g.gizmo.unapply(arc.d);
				const m = g.gizmo.unapply(arc.eval(0.5));
				const dx = b.x - a.x, dy = b.y - a.y;
				const length = Math.hypot(dx, dy);
				if (!(m.y > bottomY + 0.2 * height && m.y < bottomY + 0.8 * height &&
					(name.startsWith("rev") ? dx * dy > 0 : dx * dy < 0) &&
					Math.abs(dx) > 30 && Math.abs(dy) > 30 && length > 0.15 * para.xHeight &&
					Math.abs((m.x - a.x) * dy - (m.y - a.y) * dx) / length < 0.01)) return [];
				return [arc];
			}));
			assert.ok(straight.length >= 2, `${label}: missing straight diagonal`);
			assert.ok(straight.some((first, i) => straight.slice(i + 1).some(second => {
				const a = g.gizmo.unapply(first.a), b = g.gizmo.unapply(first.d);
				const c = g.gizmo.unapply(second.a), d = g.gizmo.unapply(second.d);
				const dx = b.x - a.x, dy = b.y - a.y;
				const ex = d.x - c.x, ey = d.y - c.y;
				const length = Math.hypot(dx, dy), otherLength = Math.hypot(ex, ey);
				return Math.abs(dx * ey - dy * ex) / (length * otherLength) < 0.001 &&
					Math.abs((c.x - a.x) * dy - (c.y - a.y) * dx) / length > 1;
			})), `${label}: diagonal sides are not parallel`);
			if (top === "Rounded" && bottom === "Rounded" && (name === "S" || name === "s")) {
				assert.ok(straight.some(arc => Math.abs(g.gizmo.unapply(arc.d).y - g.gizmo.unapply(arc.a).y) > 0.45 * height),
					`${label}: diagonal is too short`);
			}
		}
	}
});

test("straight sigmoid joins have a horizontal cut and a closed bowl", async () => {
	await Geometry.Init();
	const make = await getParametersT({ paramsDir });
	for (const slope of ["upright", "italic"]) for (const weight of [120, 400, 900]) {
		const para = make({
			shape: { serifs: "sans", spacing: "normal", weight, width: 500, slope, slopeAngle: slope === "italic" ? 9.4 : 0 },
			menu: { family: "Straight neck test", version: "34.9.0", width: 5, slope, weight },
			featureControl: { noCvSs: true, noLigation: true },
		});
		const { glyphStore: store } = buildGlyphs(para, {
			blockIsNeeded: id => ["Letter-Latin-S", "Letter-Latin-Sigmoid-S", "Mark-Above", "Mark-Below", "Mark-Overlay", "Mark-Horn-And-Angle"].includes(id),
			glyphIsNeeded: name => name.endsWith(".straightNeck") || name === "SigmoidS.serifless" || name === "sigmoidS.serifless",
		});
		for (const [name, cut] of [["SigmoidS", para.cap * 0.48], ["sigmoidS", para.xHeight * 0.6]]) {
			const g = store.queryByNameEnsured(`${name}.straightNeck`);
			const contours = new Geometry.SimplifyGeometry(g.geometry, g.gizmo, true).toBezArcs();
			const label = `${slope} ${weight} ${name}`;
			assert.equal(contours.length, 2, `${label}: bowl is disconnected or closed`);
			assert.ok(contours.flat().some(arc => {
				const a = g.gizmo.unapply(arc.a), b = g.gizmo.unapply(arc.d), m = g.gizmo.unapply(arc.eval(0.5));
				return Math.abs(a.y - cut) < 0.02 && Math.abs(b.y - cut) < 0.02 &&
					Math.abs(m.y - cut) < 0.02 && Math.abs(a.x - b.x) > 1;
			}), `${label}: missing horizontal join`);
			const standard = store.queryByNameEnsured(`${name}.serifless`);
			const standardContours = new Geometry.SimplifyGeometry(standard.geometry, standard.gizmo, true).toBezArcs();
			const height = name === "SigmoidS" ? para.cap : para.xHeight;
			for (const ratio of name === "SigmoidS" ? [0.2, 0.25] : [0.2, 0.3, 0.4]) {
				const actual = leftBowlEdges(g, contours, height * ratio);
				const expected = leftBowlEdges(standard, standardContours, height * ratio);
				assert.ok(actual.length >= 2 && expected.length >= 2, `${label}: missing bowl at ${ratio}`);
				const count = actual.length >= 4 && expected.length >= 4 ? 2 : 1;
				for (let i = 0; i < count; i++)
					assert.ok(Math.abs(actual[i] - expected[i]) < 1, `${label}: bowl changed at ${ratio}`);
			}
		}
	}
});

test("straight-neck selectors preserve derived S forms", async () => {
	await Geometry.Init();
	const make = await getParametersT({ paramsDir });
	const para = make({
		shape: { serifs: "sans", spacing: "normal", weight: 400, width: 500, slope: "upright" },
		menu: { family: "Straight neck test", version: "34.9.0", width: 5, slope: "upright", weight: 400 },
		featureControl: { noCvSs: true, noLigation: true },
	});
	const { glyphStore: store } = buildGlyphs(para, {
		blockIsNeeded: id => ["Letter-Latin-S", "Letter-Latin-Sigmoid-S", "Letter-Latin-Insular-G", "Mark-Above", "Mark-Below", "Mark-Overlay", "Mark-Horn-And-Angle"].includes(id),
		glyphIsNeeded: () => true,
	});
	for (const primeName of ["capital-s", "s"]) {
		const variants = para.variants.primes.get(primeName).variants;
		const straight = [...variants].filter(([key]) => key.startsWith("straight-neck-top-"));
		assert.equal(straight.length, 49, primeName);
		for (const [key, variant] of straight) {
			const name = primeName === "s" ? "s" : "S";
			const suffix = variant.selector[name];
			assert.ok(suffix.startsWith("straightNeckTop"), key);
			const selected = make({
				shape: { serifs: "sans", spacing: "normal", weight: 400, width: 500, slope: "upright" },
				menu: { family: "Straight neck test", version: "34.9.0", width: 5, slope: "upright", weight: 400 },
				featureControl: { noCvSs: true, noLigation: true },
				variants: { design: { [primeName]: key } },
			});
			assert.equal(selected.variantSelector[name], suffix, `${primeName}: ${key}`);
			for (const glyphName of primeName === "s"
				? ["s", "revs", "sigmoidS", "gInsularClosed"]
				: ["S", "revS", "SigmoidS", "GInsularClosed"]) {
				const glyph = store.queryByNameEnsured(`${glyphName}.${suffix}`);
				assert.ok(new Geometry.SimplifyGeometry(glyph.geometry, glyph.gizmo, true).toBezArcs().length, `${key}: ${glyphName} is empty`);
			}
			const dependent = primeName === "s"
				? [
					["sSwash", "sSwash"], ["sCurlyTail", "sSwash"], ["s", "sRTail"],
					["s", "s/palatalBase"], ["s", "s/ascBase"],
					["s/phoneticRight", "s/phoneticRight"], ["s/phoneticRight", "s/palatalPhoneticRight"],
				]
				: [["SSwash", "SSwash"], ["S", "SRTail"]];
			for (const [glyphName, selector] of dependent) {
				const glyph = store.queryByNameEnsured(`${glyphName}.${variant.selector[selector]}`);
				assert.ok(new Geometry.SimplifyGeometry(glyph.geometry, glyph.gizmo, true).toBezArcs().length, `${key}: ${selector} is empty`);
			}
		}
	}
});
