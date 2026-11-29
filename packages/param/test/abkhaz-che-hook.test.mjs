import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { buildGlyphs } from "@iosevka/font-glyphs";
import * as Geometry from "@iosevka/geometry";

import { getParametersT } from "../../font/src/param/index.mjs";

test("Abkhazian che hooks turn without reversing across widths and weights", async () => {
	await Geometry.Init();
	const make = await getParametersT({ paramsDir: fileURLToPath(new URL("../../../params", import.meta.url)) });
	for (const width of [350, 500]) for (const slope of ["upright", "italic"]) for (const weight of [120, 400, 900]) {
		const para = make({
			shape: { serifs: "sans", spacing: "normal", weight, width, slope, slopeAngle: slope === "italic" ? 9.4 : 0 },
			menu: { family: "Che hook test", version: "34.9.0", width: 5, slope, weight },
			featureControl: { noCvSs: true, noLigation: true },
		});
		const names = new Set(["Che", "che", "CheDescender", "cheDescender"].flatMap(name =>
			["flatCrossbar", "rounded"].map(variant => `cyrl/abk/${name}.${variant}`)));
		const { glyphStore } = buildGlyphs(para, {
			blockIsNeeded: id => ["Letter-Latin-Lower-E", "Mark-Above", "Mark-Below", "Mark-Overlay", "Mark-Horn-And-Angle"].includes(id),
			glyphIsNeeded: name => names.has(name),
		});
		for (const name of names) {
			const glyph = glyphStore.queryByNameEnsured(name);
			const top = name.includes("/Che") ? para.cap : para.xHeight;
			const contours = new Geometry.SimplifyGeometry(glyph.geometry, glyph.gizmo, true).toBezArcs();
			assert.ok(contours.length, name);
			for (const contour of contours) for (const arc of contour) {
				const a = glyph.gizmo.unapply(arc.a);
				const b = glyph.gizmo.unapply(arc.d);
				if (a.x < para.width * 0.32 && b.x < para.width * 0.32 &&
					a.y > top * 0.5 && b.y > top * 0.5 && a.y < top * 0.9 && b.y < top * 0.9 &&
					b.y < a.y - 0.5) {
					assert.ok(b.x >= a.x - 0.3, `${width} ${weight} ${slope} ${name}: reversed hook contour`);
				}
			}
		}
	}
});
