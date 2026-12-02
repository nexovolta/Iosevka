import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { buildGlyphs } from "@iosevka/font-glyphs";
import * as Geometry from "@iosevka/geometry";
import { getParametersT } from "../../../packages/font/src/param/index.mjs";

function crossings(glyph, contours, y) {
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

test("straight S retains its rounded terminals and complete loop", async () => {
	await Geometry.Init();
	const make = await getParametersT({ paramsDir: fileURLToPath(new URL("../../../params", import.meta.url)) });
	const names = [
		"s.topRoundedBottomRounded",
		"s.straightNeckTopRoundedBottomRounded",
		"sCurlyTail.topRoundedBottomRounded",
		"sCurlyTail.straightNeckTopRoundedBottomRounded",
	];
	for (const slope of ["upright", "italic"]) for (const weight of [120, 400, 900]) {
		const para = make({
			shape: { serifs: "sans", spacing: "normal", weight, width: 500, slope, slopeAngle: slope === "italic" ? 9.4 : 0 },
			menu: { family: "Straight S test", version: "34.9.0", width: 5, slope, weight },
			metricOverride: { xHeight: 518, cap: 693, sb: 64, archDepth: 192, smallArchDepth: 256, essRatio: 1.12 },
			featureControl: { noCvSs: true, noLigation: true },
		});
		const { glyphStore: store } = buildGlyphs(para, {
			blockIsNeeded: id => id === "Letter-Latin-S", glyphIsNeeded: name => names.includes(name),
		});
		const glyphs = names.map(name => store.queryByNameEnsured(name));
		const contours = glyphs.map(g => new Geometry.SimplifyGeometry(g.geometry, g.gizmo, true).toBezArcs());
		const label = `${slope} ${weight}`;
		for (const ratio of [0.07, 0.13, 0.22, 0.30]) {
			const y = para.xHeight * ratio;
			const expected = crossings(glyphs[2], contours[2], y);
			const actual = crossings(glyphs[3], contours[3], y);
			assert.ok(expected.length && actual.length, `${label}: missing loop at ${ratio}`);
			assert.ok(Math.abs(expected[0] - actual[0]) < 1, `${label}: loop boundary changed at ${ratio}`);
		}
		const terminalLevels = [para.shook - 2, para.shook - 0.1];
		if (para.shook > para.xHeight * 0.25 + 2)
			terminalLevels.push(para.xHeight * 0.25 - 0.1, para.xHeight * 0.25 + 0.1);
		for (const y of terminalLevels) {
			const expected = crossings(glyphs[0], contours[0], y);
			const actual = crossings(glyphs[1], contours[1], y);
			assert.ok(expected.length >= 2 && actual.length >= 2, `${label}: missing terminal`);
			assert.ok(expected.slice(0, 2).every((x, i) => Math.abs(x - actual[i]) < 0.5), `${label}: truncated terminal`);
		}
		for (const contour of contours[3]) for (let i = 0; i < contour.length; i++) {
			const a = contour[i].d, b = contour[(i + 1) % contour.length].a;
			assert.ok([a.x, a.y, b.x, b.y].every(Number.isFinite), `${label}: nonfinite loop`);
			assert.ok(Math.hypot(a.x - b.x, a.y - b.y) < 0.02, `${label}: open loop contour`);
		}
	}
});
