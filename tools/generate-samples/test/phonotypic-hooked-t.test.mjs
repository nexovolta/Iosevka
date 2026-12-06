import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { buildGlyphs } from "@iosevka/font-glyphs";
import * as Geometry from "@iosevka/geometry";
import { LocalizedForm } from "@iosevka/glyph/relation";
import { glyphPath } from "../../../packages/font/src/glyph-svg.mjs";
import { getParametersT } from "../../../packages/font/src/param/index.mjs";

const paramsDir = fileURLToPath(new URL("../../../params", import.meta.url));

function crossings(glyph, contours, y) {
	const xs = [];
	for (const arc of contours.flat()) {
		let a = glyph.gizmo.unapply(arc.eval(0));
		for (let i = 1; i <= 128; i++) {
			const b = glyph.gizmo.unapply(arc.eval(i / 128));
			if ((a.y <= y && b.y > y) || (b.y <= y && a.y > y))
				xs.push(a.x + ((b.x - a.x) * (y - a.y)) / (b.y - a.y));
			a = b;
		}
	}
	return xs.sort((a, b) => a - b);
}

test("PTMN hooked T mirrors the selected ordinary form", async () => {
	await Geometry.Init();
	const make = await getParametersT({ paramsDir });
	for (const slope of ["upright", "italic"])
		for (const weight of [120, 400, 900]) {
			const para = make({
				shape: { serifs: "sans", spacing: "normal", weight, width: 500, slope, slopeAngle: slope === "italic" ? 9.4 : 0 },
				menu: { family: "Hooked T test", version: "34.9.0", width: 5, slope, weight },
				featureControl: { noCvSs: false, noLigation: true },
			});
			const filter = {
				blockIsNeeded: (id) => ["Letter-Latin-Upper-T", "Orthography"].includes(id),
				glyphIsNeeded: (id) => /^(?:THookLeft|T(?:\.|$))/.test(id),
			};
			const { glyphStore: store } = buildGlyphs(para, filter);
			assert.equal(LocalizedForm.PTMN.get(store.queryByNameEnsured("THookLeft")), "THookLeft.phonotypic");
			const selected = para.variantSelector.T;
			assert.equal(glyphPath(store.queryByNameEnsured("THookLeft.phonotypic")), glyphPath(store.queryByNameEnsured(`THookLeft.phonotypic.${selected}`)));
			for (const suffix of ["serifless", "motionSerifed", "serifed", "baseSerifed"]) {
				const source = store.queryByNameEnsured(`THookLeft.${suffix}`);
				const mirrored = store.queryByNameEnsured(`THookLeft.phonotypic.${suffix}`);
				const sourceContours = new Geometry.SimplifyGeometry(source.geometry, source.gizmo, true).toBezArcs();
				const mirroredContours = new Geometry.SimplifyGeometry(mirrored.geometry, mirrored.gizmo, true).toBezArcs();
				assert.equal(mirroredContours.length, 1, `${slope} ${weight} ${suffix}: disconnected outline`);
				assert.equal(mirrored.advanceWidth, source.advanceWidth);
				for (const y of [0.1, 0.3, 0.5, 0.7, 0.9].map((fraction) => para.cap * fraction)) {
					const expected = crossings(source, sourceContours, y).map((x) => source.advanceWidth - x).reverse();
					const actual = crossings(mirrored, mirroredContours, y);
					assert.equal(actual.length, expected.length, `${slope} ${weight} ${suffix} y=${y}: expected ${expected}, actual ${actual}`);
					assert.ok(expected.every((x, i) => Math.abs(x - actual[i]) < 0.5), `${slope} ${weight} ${suffix}: reflection differs`);
				}
			}
			if (slope === "italic" && weight === 400) {
				const glyph = store.queryByNameEnsured("THookLeft.phonotypic");
				const dependencies = glyph._m_dependencyManager.traverseDependencies([glyph]);
				const rebuilt = buildGlyphs(para, dependencies).glyphStore.queryByNameEnsured("THookLeft.phonotypic");
				assert.equal(glyphPath(rebuilt), glyphPath(glyph));
			}
		}
});
