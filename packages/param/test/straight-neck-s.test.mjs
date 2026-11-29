import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { buildGlyphs } from "@iosevka/font-glyphs";
import * as Geometry from "@iosevka/geometry";

import { getParametersT } from "../../font/src/param/index.mjs";

const paramsDir = fileURLToPath(new URL("../../../params", import.meta.url));

test("straight-neck S and s have a straight diagonal in both outlines", async () => {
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
		for (const name of ["S", "s"]) {
			const g = store.queryByNameEnsured(name);
			const contours = new Geometry.SimplifyGeometry(g.geometry, g.gizmo, true).toBezArcs();
			assert.equal(contours.length, 1, `${slope} ${weight} ${name}: disconnected`);
			const straight = contours[0].filter(arc => {
				const a = g.gizmo.unapply(arc.a);
				const b = g.gizmo.unapply(arc.d);
				const m = g.gizmo.unapply(arc.eval(0.5));
				const dx = b.x - a.x, dy = b.y - a.y;
				const length = Math.hypot(dx, dy);
				return Math.abs(dx) > 30 && Math.abs(dy) > 30 && length > 0.15 * para.xHeight &&
					Math.abs((m.x - a.x) * dy - (m.y - a.y) * dx) / length < 0.01;
			});
			assert.ok(straight.length >= 2, `${slope} ${weight} ${name}: missing straight diagonal`);
		}
	}
});
