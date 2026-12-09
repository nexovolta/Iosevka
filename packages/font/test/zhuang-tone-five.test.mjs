import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { buildGlyphs } from "@iosevka/font-glyphs";
import * as Geometry from "@iosevka/geometry";
import { getParametersT } from "../src/param/index.mjs";

await Geometry.Init();
const make = await getParametersT({ paramsDir: fileURLToPath(new URL("../../../params", import.meta.url)) });

function crossings(glyph, y) {
	const xs = [];
	for (const contour of new Geometry.SimplifyGeometry(glyph.geometry, glyph.gizmo, true).toBezArcs()) {
		for (const arc of contour) {
			let a = glyph.gizmo.unapply(arc.eval(0));
			for (let k = 1; k <= 120; k++) {
				const b = glyph.gizmo.unapply(arc.eval(k / 120));
				if ((a.y <= y && b.y > y) || (b.y <= y && a.y > y))
					xs.push(a.x + (b.x - a.x) * (y - a.y) / (b.y - a.y));
				a = b;
			}
		}
	}
	return xs.sort((a, b) => a - b);
}

test("Zhuang tone five extends its top bar left for every stem slope", () => {
	for (const slope of ["upright", "italic"]) for (const weight of [120, 420, 920]) {
		for (const five of ["upright-arched-serifless", "oblique-arched-serifless", "more-oblique-arched-serifless"]) {
			const para = make({
				shape: { serifs: "sans", slope, slopeAngle: slope === "italic" ? 10 : 0, spacing: "term", weight, width: 500 },
				menu: { family: "Zhuang tone five", version: "34.9.0", width: 5, slope, weight },
				variants: { design: { five } },
				featureControl: { noCvSs: true, noLigation: true },
			});
			const store = buildGlyphs(para, {
				blockIsNeeded: id => id === "Digits-Five",
				glyphIsNeeded: id => /^zhuang[Tt]one[Ff]ive/.test(id),
			}).glyphStore;
			for (const [cp, top] of [[0x1bc, para.cap], [0x1bd, para.xHeight]]) {
				const xs = crossings(store.queryByUnicodeEnsured(cp), Math.round(top) - 0.25 * para.stroke);
				assert.equal(xs.length, 2, `${slope} ${weight} ${five} U+${cp.toString(16)}`);
				assert.ok(Math.abs(xs[0] - Math.round(para.sb)) < 1, `${slope} ${weight} ${five} U+${cp.toString(16)}: ${xs[0]}`);
			}
		}
	}
});
