import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { buildGlyphs } from "@iosevka/font-glyphs";
import * as Geometry from "@iosevka/geometry";
import { getParametersT } from "../../../packages/font/src/param/index.mjs";

const paramsDir = fileURLToPath(new URL("../../../params", import.meta.url));
const bodies = [
	"closedCrossingSerifless",
	"semiOpenNonCrossingSeriflessDiagonalCrossbar",
	"openCrossingSeriflessDiagonalCrossbarFalling",
];
const upperHooks = ["bentHook", "flatHook", "cornerHook", "verticalCut", "diagonalCut"];
const lowerHooks = [...upperHooks, "narrowBentHook", "diagonalTailed", "straight"];

test("cuatrillos preserve four bodies and follow the corresponding J hooks", async () => {
	await Geometry.Init();
	const make = await getParametersT({ paramsDir });
	for (const slope of ["upright", "italic"])
		for (const weight of [120, 400, 900]) {
			const para = make({
				shape: { serifs: "sans", spacing: "normal", weight, width: 500, slope, slopeAngle: slope === "italic" ? 9.4 : 0 },
				menu: { family: "Cuatrillo test", version: "34.9.0", width: 5, slope, weight },
				featureControl: { noCvSs: false, noLigation: true },
				variants: { design: { four: "semi-open-non-crossing-serifless-rising", "capital-j": "corner-hooked-serifless", j: "diagonal-tailed-serifless" } },
			});
			const { glyphStore: store } = buildGlyphs(para, {
				blockIsNeeded: (id) => id === "Digits-Four",
				glyphIsNeeded: (name) => /^(?:Cuatrillo|cuatrillo)(?:\.|$)/.test(name),
			});
			for (const [name, hooks, primeName, selector, selected] of [
				["Cuatrillo", upperHooks, "capital-j", "Cuatrillo/hook", "cornerHook"],
				["cuatrillo", lowerHooks, "j", "cuatrillo/hook", "diagonalTailed"],
			]) {
				const root = store.queryByNameEnsured(name);
				const prime = para.variants.primes.get(primeName);
				for (const body of bodies)
					for (const hook of hooks) {
						const glyphName = `${name}.${body}.${hook}`;
						const glyph = store.queryByNameEnsured(glyphName);
						const contours = new Geometry.SimplifyGeometry(glyph.geometry, glyph.gizmo, true).toContours();
						assert.ok(contours.length, `${slope} ${weight} ${glyphName}`);
						assert.ok(contours.flat().every((p) => Number.isFinite(p.x) && Number.isFinite(p.y)), glyphName);
					}
				for (const hook of hooks) {
					const cv = [...prime.variants.values()].find((v) => v.selector[selector] === hook);
					assert.ok(cv, `${primeName} ${hook}`);
					assert.equal(cv.get(root), `${name}.semiOpenNonCrossingSeriflessDiagonalCrossbar.${hook}`);
				}
				const fourCv = [...para.variants.primes.get("four").variants.values()].find(
					(v) => v.selector["four/sansSerif"] === bodies[0],
				);
				assert.equal(fourCv.get(root), `${name}.${bodies[0]}.${selected}`);
				assert.equal(store.queryByUnicodeEnsured(name === "Cuatrillo" ? 0xA72C : 0xA72D), root);
			}
		}
});
