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

test("PTMN capital eth has an upper crossed spur and a plain baseline", async () => {
	await Geometry.Init();
	const make = await getParametersT({ paramsDir });
	for (const width of [400, 500, 600])
	for (const slope of ["upright", "italic"])
		for (const weight of [120, 400, 900]) {
			const para = make({
				shape: { serifs: "sans", spacing: "normal", weight, width, slope, slopeAngle: slope === "italic" ? 9.4 : 0 },
				menu: { family: "Capital eth test", version: "34.9.0", width: 5, slope, weight },
				featureControl: { noCvSs: false, noLigation: true },
			});
			const filter = {
				blockIsNeeded: (id) => ["Letter-Latin-Upper-D", "Orthography"].includes(id),
				glyphIsNeeded: (id) => /^(?:Eth|DStroke|africanD|D(?:\.|$))/.test(id),
			};
			const { glyphStore: store } = buildGlyphs(para, filter);
			const glyph = store.queryByNameEnsured("Eth.phonotypic");
			assert.equal(LocalizedForm.PTMN.get(store.queryByNameEnsured("Eth")), "Eth.phonotypic");
			assert.ok(!LocalizedForm.PTMN.get(store.queryByNameEnsured("DStroke")));
			assert.ok(!LocalizedForm.PTMN.get(store.queryByNameEnsured("africanD")));
			assert.equal(glyphPath(glyph), glyphPath(store.queryByNameEnsured(`Eth.phonotypic.${para.variantSelector.D}`)));
			for (const body of ["standard", "moreRounded", "diamond"])
				for (const serif of ["serifless", "unilateralSerifed", "bilateralSerifed"]) {
					const variant = store.queryByNameEnsured(`Eth.phonotypic.${body}${serif[0].toUpperCase()}${serif.slice(1)}`);
					const contours = new Geometry.SimplifyGeometry(variant.geometry, variant.gizmo, true).toBezArcs();
					assert.equal(contours.length, 2, `${slope} ${weight} ${body}/${serif}: missing counter or disconnected outline`);
					const above = crossings(variant, contours, para.cap * 1.04);
					const below = crossings(variant, contours, para.cap * 0.96 - para.stroke);
					assert.equal(above.length, 2, `${slope} ${weight} ${body}/${serif}: missing upper vertical stroke`);
					const center = (above[0] + above[1]) / 2;
					assert.ok(below.some((x, i) => i % 2 === 0 && x < center && below[i + 1] > center), `${slope} ${weight} ${body}/${serif}: vertical stroke does not cross the spur`);
					const mid = crossings(variant, contours, para.cap / 2);
					assert.ok(center < mid[0], `${slope} ${weight} ${body}/${serif}: spur is not left of the stem`);
					const xs = contours.flat().flatMap((arc) => [arc.a, arc.b, arc.c, arc.d].map((p) => variant.gizmo.unapply(p).x));
					assert.ok(Math.min(...xs) >= -1 && Math.max(...xs) <= variant.advanceWidth + 1, `${width} ${slope} ${weight} ${body}/${serif}: outline exceeds advance`);
					const minY = Math.min(...contours.flat().flatMap((arc) => [arc.a, arc.b, arc.c, arc.d].map((p) => variant.gizmo.unapply(p).y)));
					assert.ok(minY > -para.cap * 0.05, `${slope} ${weight} ${body}/${serif}: unexpected bottom extension`);
				}
			if (slope === "italic" && weight === 400) {
				const dependencies = glyph._m_dependencyManager.traverseDependencies([glyph]);
				const rebuilt = buildGlyphs(para, dependencies).glyphStore.queryByNameEnsured("Eth.phonotypic");
				assert.equal(glyphPath(rebuilt), glyphPath(glyph));
			}
		}
});
