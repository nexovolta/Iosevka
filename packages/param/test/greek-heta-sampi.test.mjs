import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { buildGlyphs } from "@iosevka/font-glyphs";
import * as Geometry from "@iosevka/geometry";
import { AnyCv } from "@iosevka/glyph/relation";
import * as TypoGeom from "typo-geom";

import { getParametersT } from "../../font/src/param/index.mjs";

const paramsDir = fileURLToPath(new URL("../../../params", import.meta.url));

function params(makePara, slope, weight, design = {}, noCvSs = true) {
	return makePara({
		shape: { serifs: "sans", spacing: "normal", weight, width: 500, slope, slopeAngle: slope === "italic" ? 9.4 : 0 },
		menu: { family: "Greek variant test", version: "34.9.0", width: 5, slope, weight },
		featureControl: { noCvSs, noLigation: true },
		variants: { design },
	});
}

function build(para) {
	return buildGlyphs(para, {
		blockIsNeeded: id => ["Letter-Latin-Upper-H", "Letter-Latin-Upper-Lambda-Delta", "Letter-Greek-Sampi", "Mark-Overlay"].includes(id),
		glyphIsNeeded: () => true,
	}).glyphStore;
}

test("heta and capital sampi follow their source selectors and character variants", async () => {
	await Geometry.Init();
	const makePara = await getParametersT({ paramsDir });
	const para = params(makePara, "upright", 400, {
		"capital-h": "diagonal-crossbar-rising-top-left-serifed",
		"capital-lambda": "curly-tri-serifed",
	}, false);
	const store = build(para);
	for (const [group, glyphs] of [
		["capital-h", ["HLeftHalf", "hLeftHalf", "grek/Heta", "grek/heta"]],
		["capital-lambda", ["grek/Lambda", "grek/Sampi"]],
	]) {
		for (const variant of para.variants.primes.get(group).variants.values()) {
			for (const name of glyphs) {
				const glyph = store.queryByNameEnsured(name);
				const cv = AnyCv.query(glyph).find(cv => cv.tag === variant.tag && cv.rank === variant.rank);
				assert.ok(cv, `${name}: missing ${variant.tag} rank ${variant.rank}`);
				assert.ok(store.queryByNameEnsured(cv.get(glyph)).geometry.toBezArcs().length, `${name}: empty CV glyph`);
			}
		}
	}
	for (const [a, b] of [["grek/Heta", "HLeftHalf"], ["grek/heta", "hLeftHalf"]]) {
		const difference = new Geometry.BooleanGeometry(TypoGeom.Boolean.ClipType.Xor, [
			store.queryByNameEnsured(a).geometry, store.queryByNameEnsured(b).geometry,
		]).toBezArcs();
		assert.equal(difference.length, 0, `${a} differs from ${b}`);
		for (const variant of para.variants.primes.get("capital-h").variants.values()) {
			const glyph = store.queryByNameEnsured(a);
			const source = store.queryByNameEnsured(b);
			const cv = AnyCv.query(glyph).find(x => x.tag === variant.tag && x.rank === variant.rank);
			const sourceCv = AnyCv.query(source).find(x => x.tag === variant.tag && x.rank === variant.rank);
			const delta = new Geometry.BooleanGeometry(TypoGeom.Boolean.ClipType.Xor, [
				store.queryByNameEnsured(cv.get(glyph)).geometry,
				store.queryByNameEnsured(sourceCv.get(source)).geometry,
			]).toBezArcs();
			assert.equal(delta.length, 0, `${a} CV rank ${variant.rank} differs from ${b}`);
		}
	}
	const sampi = store.queryByNameEnsured("grek/Sampi");
	for (const variant of para.variants.primes.get("capital-lambda").variants.values()) {
		const cv = AnyCv.query(sampi).find(x => x.tag === variant.tag && x.rank === variant.rank);
		assert.equal(cv.get(sampi), `grek/Sampi.${variant.selector["grek/Lambda"]}`);
	}
	assert.deepEqual(store.queryByNameEnsured("grek/Sampi").geometry.toBezArcs(),
		store.queryByNameEnsured("grek/Sampi.curlyTriSerifed").geometry.toBezArcs());
});

test("all capital sampi variants form intact outlines across weights and slopes", async () => {
	await Geometry.Init();
	const makePara = await getParametersT({ paramsDir });
	for (const slope of ["upright", "italic"]) for (const weight of [120, 400, 900]) {
		const para = params(makePara, slope, weight);
		const store = build(para);
		for (const variant of para.variants.primes.get("capital-lambda").variants.values()) {
			const suffix = variant.selector["grek/Lambda"];
			const sampi = store.queryByNameEnsured(`grek/Sampi.${suffix}`);
			const lambda = store.queryByNameEnsured(`grek/Lambda.${suffix}`);
			const contours = new Geometry.SimplifyGeometry(sampi.geometry, sampi.gizmo, true).toContours();
			assert.equal(contours.length, 1, `${slope} ${weight} ${suffix}: disconnected outline`);
			assert.ok(contours.flat().every(p => Number.isFinite(p.x) && Number.isFinite(p.y)), `${slope} ${weight} ${suffix}`);
			const added = new Geometry.BooleanGeometry(TypoGeom.Boolean.ClipType.Difference, [sampi.geometry, lambda.geometry]).toBezArcs();
			assert.ok(added.length, `${slope} ${weight} ${suffix}: missing internal stroke`);
			const points = added.flatMap(c => c.flatMap(a => [sampi.gizmo.unapply(a.a), sampi.gizmo.unapply(a.d)]));
			const top = Math.max(...lambda.geometry.toBezArcs().flatMap(c => c.flatMap(a =>
				[lambda.gizmo.unapply(a.a).y, lambda.gizmo.unapply(a.d).y])));
			assert.ok(Math.min(...points.map(p => p.y)) < 0.1 * top, `${slope} ${weight} ${suffix}: missing lower inner stroke`);
			assert.ok(Math.max(...points.map(p => p.y)) > 0.4 * top, `${slope} ${weight} ${suffix}: missing upper inner stroke`);
		}
	}
});
