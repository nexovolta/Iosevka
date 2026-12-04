import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { buildGlyphs } from "@iosevka/font-glyphs";
import * as Geom from "@iosevka/geometry";
import { getParametersT } from "../../../packages/font/src/param/index.mjs";

const paramsDir = fileURLToPath(new URL("../../../params", import.meta.url));
const hooks = ["serifless", "flatHook", "cornerHook", "diagonalCut"];

function crossings(glyph, y) {
	const contours = new Geom.SimplifyGeometry(glyph.geometry, glyph.gizmo, true).toBezArcs();
	const xs = [];
	for (const contour of contours) for (const arc of contour) {
		let a = glyph.gizmo.unapply(arc.eval(0));
		for (let i = 1; i <= 80; i++) {
			const b = glyph.gizmo.unapply(arc.eval(i / 80));
			if ((a.y <= y && b.y > y) || (b.y <= y && a.y > y))
				xs.push(a.x + (b.x - a.x) * (y - a.y) / (b.y - a.y));
			a = b;
		}
	}
	return xs.sort((a, b) => a - b);
}

test("TZ and tz share the phonetic ezh body and connect its bar to the stem", async () => {
	await Geom.Init();
	const make = await getParametersT({ paramsDir });
	for (const spacing of ["term", "quasi-proportional"]) for (const slope of ["upright", "italic"]) for (const weight of [260, 530, 930]) {
		const para = make({
			shape: { serifs: "sans", spacing, weight, width: 586, slope, slopeAngle: slope === "italic" ? 10 : 0 },
			menu: { family: "TZ phonetic test", version: "34.9.0", width: 5, slope, weight },
			featureControl: { noCvSs: true, noLigation: true },
			metricOverride: { xHeight: 518, cap: 693, descender: -186, sb: weight === 260 ? 82 : weight === 530 ? 72 : 60, archDepth: 192, smallArchDepth: 256 },
		});
		const { glyphStore } = buildGlyphs(para, {
			blockIsNeeded: id => id === "Letter-Latin-Ezh",
			glyphIsNeeded: name => name === "TZ" || name === "tz" || name.startsWith("TZ/") || name.startsWith("tz/") || name.startsWith(".tz/") || name.startsWith("ezh/phoneticRight"),
		});
		for (const hook of hooks) {
			const upper = glyphStore.queryByNameEnsured(`TZ/ezh.straightSerifless.${hook}`);
			const lower = glyphStore.queryByNameEnsured(`tz/ezh.straightSerifless.${hook}`);
			for (const y of [-150, -100, -50, 0, 50, 100, 150, 200, 300]) {
				const a = crossings(upper, y);
				const b = crossings(lower, y);
				assert.ok(a.length >= 2, `${hook}, ${spacing} ${weight} ${slope}: missing ezh at y=${y}`);
				assert.equal(a.length, b.length, `${hook}, ${spacing} ${weight} ${slope}: inconsistent ezh body at y=${y}`);
				for (let i = 0; i < a.length; i++)
					assert.ok(Math.abs(a[i] - b[i]) < 0.1, `${hook}, ${spacing} ${weight} ${slope}: ezh bodies differ at y=${y}`);
			}
			const y = para.xHeight - 0.15 * para.stroke;
			for (const [stemName, ezh] of [["TZ/T.serifless", upper], ["tz/t.flatHook", lower]]) {
				const stem = crossings(glyphStore.queryByNameEnsured(stemName), y);
				const bar = crossings(ezh, y);
				assert.equal(bar.length, 2, `${stemName}, ${hook}, ${spacing} ${weight} ${slope}: broken top bar`);
				assert.ok(stem.some((x, i) => i % 2 === 0 && Math.min(stem[i + 1], bar[1]) - Math.max(x, bar[0]) > 0),
					`${stemName}, ${hook}, ${spacing} ${weight} ${slope}: bar does not meet the stem`);
			}
			if (spacing === "term" && weight === 530 && slope === "italic") for (const glyph of [upper, lower]) {
				const filter = glyph._m_dependencyManager.traverseDependencies([glyph]);
				const rebuilt = buildGlyphs(para, filter).glyphStore.queryByNameEnsured(glyph.identifier);
				for (const y of [-100, 100, 300, para.xHeight - 0.15 * para.stroke]) {
					const expected = crossings(glyph, y);
					const actual = crossings(rebuilt, y);
					assert.equal(actual.length, expected.length, `${glyph.identifier}: recursive build changed crossings at y=${y}`);
					for (let i = 0; i < actual.length; i++)
						assert.ok(Math.abs(actual[i] - expected[i]) < 0.1, `${glyph.identifier}: recursive build changed shape at y=${y}`);
				}
			}
		}
	}
});

test("the extended tz bar reaches the selected t stem", async () => {
	await Geom.Init();
	const make = await getParametersT({ paramsDir });
	for (const t of ["flat-hooked", "flat-hooked-asymmetric", "diagonal-tailed-asymmetric", "hookless-asymmetric-shorter-neck"])
		for (const spacing of ["term", "quasi-proportional"])
			for (const slope of ["upright", "italic"])
				for (const weight of [260, 530, 930]) {
					const para = make({
						shape: { serifs: "sans", spacing, weight, width: 586, slope, slopeAngle: slope === "italic" ? 10 : 0 },
						menu: { family: "TZ phonetic test", version: "34.9.0", width: 5, slope, weight },
						featureControl: { noCvSs: true, noLigation: true },
						variants: { design: { t } },
						metricOverride: { xHeight: 518, cap: 693, descender: -186, sb: weight === 260 ? 82 : weight === 530 ? 72 : 60, archDepth: 192, smallArchDepth: 256 },
					});
					const { glyphStore } = buildGlyphs(para, {
						blockIsNeeded: id => id === "Letter-Latin-Ezh",
						glyphIsNeeded: name => name === "tz" || name.startsWith("tz/") || name.startsWith(".tz/") || name.startsWith("ezh/phoneticRight"),
					});
					const stemGlyph = glyphStore.queryByNameEnsured("tz/t");
					const barGlyph = glyphStore.queryByNameEnsured("tz/ezh");
					const stem = crossings(stemGlyph, para.xHeight + 2);
					const bar = barGlyph.gizmo.unapply(barGlyph.baseAnchors.tzBarJoin);
					const joined = crossings(glyphStore.queryByNameEnsured("tz"), para.xHeight - 0.95 * bar.y);
					assert.equal(stem.length, 2, `${t}: expected one stem above the crossbar`);
					assert.ok(joined.some((x, i) => i % 2 === 0 && x < stem[1] && joined[i + 1] > stem[1] + 0.4 * para.stroke),
						`${t}, ${spacing} ${weight} ${slope}: step or gap at the bar join`);
					if (t === "hookless-asymmetric-shorter-neck" && spacing === "term" && weight === 530 && slope === "italic") {
						const glyph = glyphStore.queryByNameEnsured("tz");
						const filter = glyph._m_dependencyManager.traverseDependencies([glyph]);
						const rebuilt = buildGlyphs(para, filter).glyphStore.queryByNameEnsured("tz");
						const actual = crossings(rebuilt, para.xHeight - 0.95 * bar.y);
						assert.equal(actual.length, joined.length, "recursive build changed the bar join");
						for (let i = 0; i < actual.length; i++) assert.ok(Math.abs(actual[i] - joined[i]) < 0.1);
					}
				}
});

test("the extended tz bar leaves enough room for the ezh bend", async () => {
	await Geom.Init();
	const make = await getParametersT({ paramsDir });
	const para = make({
		shape: { serifs: "sans", spacing: "term", weight: 420, width: 500, slope: "upright", slopeAngle: 0 },
		menu: { family: "TZ phonetic test", version: "34.9.0", width: 5, slope: "upright", weight: 420 },
		featureControl: { noCvSs: true, noLigation: true },
	});
	const { glyphStore } = buildGlyphs(para, {
		blockIsNeeded: id => id === "Letter-Latin-Ezh",
		glyphIsNeeded: name => name.startsWith("TZ/") || name.startsWith("tz/") || name.startsWith(".tz/") || name.startsWith("ezh/phoneticRight"),
	});
	for (const name of ["TZ/ezh.straightSerifless.cornerHook", "tz/ezh.straightSerifless.cornerHook"]) {
		const glyph = glyphStore.queryByNameEnsured(name);
		const contours = new Geom.SimplifyGeometry(glyph.geometry, glyph.gizmo, true).toContours();
		const body = contours.flat().filter(point => point.y < 0.75 * para.xHeight);
		const width = Math.max(...body.map(point => point.x)) - Math.min(...body.map(point => point.x));
		const nose = Math.max(0, ...contours.flatMap(contour => contour.map((point, i) => {
			const next = contour[(i + 1) % contour.length];
			return point.type === 0 && next.type === 0 && Math.abs(point.y - next.y) < 1
				&& point.y > 0.2 * para.xHeight && point.y < 0.5 * para.xHeight
				? Math.abs(point.x - next.x) : 0;
		})));
		assert.ok(nose >= 0.2 * width, `${name}: ezh bend is too short (${nose} / ${width})`);
	}
});
