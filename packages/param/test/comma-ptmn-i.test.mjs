import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { buildGlyphs } from "@iosevka/font-glyphs";
import * as Geometry from "@iosevka/geometry";
import { Transform } from "@iosevka/geometry/transform";
import { LocalizedForm } from "@iosevka/glyph/relation";
import * as TypoGeom from "typo-geom";

import { getParametersT } from "../../font/src/param/index.mjs";

const paramsDir = fileURLToPath(new URL("../../../params", import.meta.url));

function parameters(make, weight, slope, comma = "round", noCvSs = true) {
	return make({
		shape: { serifs: "sans", spacing: "normal", weight, width: 500, slope, slopeAngle: slope === "italic" ? 9.4 : 0 },
		menu: { family: "Comma PTMN test", version: "34.9.0", width: 5, slope, weight },
		featureControl: { noCvSs, noLigation: true },
		variants: { design: { "diacritic-comma": comma } },
	});
}

function area(arcs) {
	return Math.abs(arcs.reduce((sum, contour) => {
		const points = contour.flatMap(a => Array.from({ length: 32 }, (_, i) => a.eval(i / 32)));
		return sum + points.reduce((s, p, i) => {
			const q = points[(i + 1) % points.length];
			return s + p.x * q.y - q.x * p.y;
		}, 0) / 2;
	}, 0));
}

const blocks = new Set([
	"Mark-Above", "Mark-Below", "Mark-Horn-And-Angle", "Mark-Overlay",
	"Letter-Latin-Lower-D", "Letter-Latin-Lower-I", "Letter-Latin-Lower-T",
	"Letter-Latin-Upper-I", "Digits-Four",
]);

test("corner and bottom-cut side commas do not overlap their letter", async () => {
	await Geometry.Init();
	const make = await getParametersT({ paramsDir });
	for (const slope of ["upright", "italic"]) for (const weight of [120, 400, 900])
		for (const comma of ["corner", "bottom-cut"]) {
			const para = parameters(make, weight, slope, comma);
			const { glyphStore: store } = buildGlyphs(para, {
				blockIsNeeded: id => blocks.has(id),
				glyphIsNeeded: () => true,
			});
			for (const [name, base, mark] of [
				["dCaron", "dCaron/base", "commaTR"], ["lCaron", "l", "commaTR"],
				["tCaron", "t", "commaTR"], ["CuatrilloComma", "Cuatrillo", "commaBR"],
				["cuatrilloComma", "cuatrillo", "commaBR"],
			]) {
				const glyph = store.queryByNameEnsured(name);
				const body = store.queryByNameEnsured(base);
				const commaGlyph = store.queryByNameEnsured(mark);
				const difference = new Geometry.BooleanGeometry(TypoGeom.Boolean.ClipType.Difference, [glyph.geometry, body.geometry]).toBezArcs();
				const markArea = area(commaGlyph.geometry.toBezArcs());
				assert.ok(markArea > 0, `${name}: missing comma`);
				assert.ok(area(difference) >= markArea * 0.995, `${slope} ${weight} ${comma} ${name}: comma area ${area(difference)} of ${markArea}`);
			}
		}
});

test("bottom-cut and corner commas stay small across weights", async () => {
	await Geometry.Init();
	const make = await getParametersT({ paramsDir });
	const ratios = [];
	for (const weight of [120, 400, 900]) {
		const { glyphStore: store } = buildGlyphs(parameters(make, weight, "upright"), {
			blockIsNeeded: id => id === "Mark-Above",
			glyphIsNeeded: () => true,
		});
		const spans = name => {
			const g = store.queryByNameEnsured(name);
			const points = g.geometry.toBezArcs().flatMap(c => c.flatMap(a =>
				Array.from({ length: 32 }, (_, i) => a.eval(i / 32))));
			return [
				Math.max(...points.map(p => p.x)) - Math.min(...points.map(p => p.x)),
				Math.max(...points.map(p => p.y)) - Math.min(...points.map(p => p.y)),
			];
		};
		const tick = spans("commaAbove.tick");
		const current = [];
		for (const suffix of ["bottomCut", "corner"]) {
			const name = `commaAbove.${suffix}`;
			const mark = spans(name);
			const ratio = mark.map((n, i) => n / tick[i]);
			assert.ok(ratio.every(n => n < 0.96), `${weight} ${name}: ${ratio}`);
			const punctuation = spans(`commaAbovePunctuation.${suffix}`);
			assert.ok(punctuation[0] / tick[0] > 1.2 && punctuation[1] / tick[1] > 1.15,
				`${weight} punctuation ${suffix}: ${punctuation}`);
			current.push(ratio);
		}
		ratios.push(current);
	}
	for (let variant = 0; variant < 2; variant++) {
		assert.ok(ratios[0][variant].every((n, i) => n < ratios[2][variant][i]));
	}
});

test("PTMN mirrored small-cap I hooks join without end spurs", async () => {
	await Geometry.Init();
	const make = await getParametersT({ paramsDir });
	for (const slope of ["upright", "italic"]) for (const weight of [120, 400, 900]) {
		const para = parameters(make, weight, slope);
		const { glyphStore: store } = buildGlyphs(para, {
			blockIsNeeded: id => blocks.has(id),
			glyphIsNeeded: () => true,
		});
		for (const [name, top] of [["smcpICap.phonotypic", para.cap], ["smcpI.phonotypic", para.xHeight]]) {
			const g = store.queryByNameEnsured(name);
			const contours = new Geometry.SimplifyGeometry(g.geometry, g.gizmo, true).toContours();
			assert.equal(contours.length, 1, `${slope} ${weight} ${name}`);
			const points = contours[0].map(p => g.gizmo.unapply(p));
			assert.ok(points.every(p => Number.isFinite(p.x) && Number.isFinite(p.y)));
			assert.ok(Math.abs(Math.min(...points.map(p => p.y))) < 3, name);
			assert.ok(Math.abs(Math.max(...points.map(p => p.y)) - top) < 3, name);
			const upright = Geometry.TransformedGeometry.create(g.gizmo.inverse(), g.geometry);
			const mirrored = Geometry.TransformedGeometry.create(new Transform(1, 0, 0, -1, 0, top), upright);
			const delta = new Geometry.BooleanGeometry(TypoGeom.Boolean.ClipType.Xor, [upright, mirrored]).toBezArcs();
			assert.ok(area(delta) < 1, `${slope} ${weight} ${name}: uneven italic transformation`);
		}
	}
});

test("barred iota strokes are centered, shortened, and joined", async () => {
	await Geometry.Init();
	const make = await getParametersT({ paramsDir });
	for (const slope of ["upright", "italic"]) for (const weight of [120, 400, 900]) {
		const para = parameters(make, weight, slope, "round", false);
		const { glyphStore: store } = buildGlyphs(para, {
			blockIsNeeded: id => ["Orthography", "Letter-Latin-Lower-I", "Letter-Latin-Upper-J", "Mark-Above", "Mark-Below", "Mark-Overlay", "Mark-Horn-And-Angle"].includes(id),
			glyphIsNeeded: name => !name.startsWith("dotlessiPigtail") && ["latn/iota", "dotlessi", "smcpJ", "barOver", "tittleAbove", "dotAbove"].some(prefix => name.startsWith(prefix)),
		});
		assert.equal(LocalizedForm.PTMN.get(store.queryByUnicode(0x1D7C)), "latn/iotaBar.phonotypic");
		for (const suffix of ["", ".phonotypic"]) {
			const base = store.queryByNameEnsured(`latn/iota${suffix}`);
			const barred = store.queryByNameEnsured(`latn/iotaBar${suffix}`);
			const overlay = base.gizmo.unapply(base.baseAnchors.overlay);
			const sample = (arcs, gizmo) => arcs.flatMap(c => c.flatMap(a =>
				Array.from({ length: 128 }, (_, i) => gizmo.unapply(a.eval(i / 128)))));
			const stem = sample(base.geometry.toBezArcs(), base.gizmo)
				.filter(p => Math.abs(p.y - overlay.y) < 0.08 * para.xHeight);
			assert.ok(stem.length, `${weight} ${slope} ${suffix}: missing stem`);
			const left = Math.min(...stem.map(p => p.x)), right = Math.max(...stem.map(p => p.x));
			const extra = new Geometry.BooleanGeometry(TypoGeom.Boolean.ClipType.Difference, [barred.geometry, base.geometry]);
			const bar = sample(extra.toBezArcs(), barred.gizmo);
			assert.ok(bar.length, `${weight} ${slope} ${suffix}: missing stroke`);
			const x0 = Math.min(...bar.map(p => p.x)), x1 = Math.max(...bar.map(p => p.x));
			assert.ok(x0 < left && x1 > right, `${weight} ${slope} ${suffix}: stroke does not cross stem`);
			assert.ok(Math.abs((x0 + x1 - left - right) / 2) < 2, `${weight} ${slope} ${suffix}: off-center`);
			const regularBar = sample(store.queryByNameEnsured("barOver").geometry.toBezArcs(), barred.gizmo);
			assert.ok(x1 - x0 < Math.max(...regularBar.map(p => p.x)) - Math.min(...regularBar.map(p => p.x)),
				`${weight} ${slope} ${suffix}: stroke was not shortened`);
			const contours = new Geometry.SimplifyGeometry(barred.geometry, barred.gizmo, true).toBezArcs();
			assert.equal(contours.length, suffix ? 2 : 1, `${weight} ${slope} ${suffix}: incorrect winding or disconnected stroke`);
		}
	}
});

test("PTMN applies to barred iota and barred and superscript small-cap I", async () => {
	await Geometry.Init();
	const make = await getParametersT({ paramsDir });
	const { glyphStore: store } = buildGlyphs(parameters(make, 400, "italic", "round", false));
	for (const [cp, expected] of [
		[0x1D7B, "smcpIBar.phonotypic"], [0x1D7C, "latn/iotaBar.phonotypic"],
		[0x1DA6, "sup{smcpI.phonotypic}"],
		[0x1DA7, "sup{smcpIBar.phonotypic}"],
	]) {
		const glyph = store.queryByUnicode(cp);
		assert.ok(glyph, cp.toString(16));
		const target = LocalizedForm.PTMN.get(glyph);
		assert.equal(target, expected, cp.toString(16));
		assert.ok(store.queryByNameEnsured(target).geometry.toBezArcs().length);
	}
	const barred = store.queryByNameEnsured("latn/iotaBar.phonotypic");
	const base = store.queryByNameEnsured("latn/iota.phonotypic");
	const stroke = new Geometry.BooleanGeometry(TypoGeom.Boolean.ClipType.Difference, [barred.geometry, base.geometry]);
	assert.ok(area(stroke.toBezArcs()) > 0, "barred PTMN iota retains its stroke");
});
