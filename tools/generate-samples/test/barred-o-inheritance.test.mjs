import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { buildGlyphs } from "@iosevka/font-glyphs";
import * as Geometry from "@iosevka/geometry";
import { CvDecompose, LocalizedForm } from "@iosevka/glyph/relation";
import { glyphPath } from "../../../packages/font/src/glyph-svg.mjs";
import { getParametersT } from "../../../packages/font/src/param/index.mjs";

const paramsDir = fileURLToPath(new URL("../../../params", import.meta.url));

test("barred O selectors independently control PTMN barred U and tau gallicum", async () => {
	await Geometry.Init();
	const make = await getParametersT({ paramsDir });
	for (const slope of ["upright", "italic"])
		for (const weight of [120, 400, 900]) {
			const para = make({
				shape: { serifs: "sans", spacing: "normal", weight, width: 500, slope, slopeAngle: slope === "italic" ? 9.4 : 0 },
				menu: { family: "Barred letter test", version: "34.9.0", width: 5, slope, weight },
				featureControl: { noCvSs: false, noLigation: true },
				variants: { design: { "capital-o-bar": "diagonal-crossbar-rising", "lower-o-bar": "diagonal-crossbar-falling", "capital-h": "diagonal-crossbar-falling" } },
			});
			const { glyphStore: store } = buildGlyphs(para, {
				blockIsNeeded: (id) => ["Letter-Latin-O", "Letter-Latin-U", "Letter-Latin-Upper-D", "Letter-Latin-Lower-D", "Mark-Overlay", "Orthography"].includes(id),
				glyphIsNeeded: (id) => /^(?:OBar|oBar|UBar|uBar|TauGallicum|tauGallicum|U(?:\.|$)|u(?:\.|$)|D\.|d\.|hStrike)/.test(id),
			});
			const path = (name) => glyphPath(store.queryByNameEnsured(name));
			for (const [name, base, prime, direction] of [
				["UBar.phonotypic", "U", "capital-o-bar", "diagonalCrossbar"],
				["uBar.phonotypic", "u", "lower-o-bar", "diagonalCrossbarFalling"],
				["TauGallicum", "D", "capital-o-bar", "diagonalCrossbar"],
				["tauGallicum", "d", "lower-o-bar", "diagonalCrossbarFalling"],
			]) {
				const root = store.queryByNameEnsured(name);
				const body = para.variantSelector[base];
				assert.equal(path(name), path(`${name}.${body}.${direction}`), name);
				const barPrime = para.variants.primes.get(prime);
				for (const [key, suffix] of [["standard", "standard"], ["diagonal-crossbar-rising", "diagonalCrossbar"], ["diagonal-crossbar-falling", "diagonalCrossbarFalling"]]) {
					const cv = barPrime.variants.get(key);
					assert.equal(cv.get(root), `${name}.${body}.${suffix}`);
					assert.ok(path(cv.get(root)), `${name} ${key}`);
				}
				assert.notEqual(path(`${name}.${body}.standard`), path(`${name}.${body}.${direction}`));
				if (slope === "italic" && weight === 400) {
					const filter = root._m_dependencyManager.traverseDependencies([root]);
					const rebuilt = buildGlyphs(para, filter).glyphStore.queryByNameEnsured(name);
					assert.equal(glyphPath(rebuilt), glyphPath(root), `${name}: recursive build`);
				}
			}
			assert.equal(LocalizedForm.PTMN.get(store.queryByNameEnsured("UBar")), "UBar.phonotypic");
			assert.equal(LocalizedForm.PTMN.get(store.queryByNameEnsured("uBar")), "uBar.phonotypic");
			for (const [name, base, prime] of [["UBar", "U", "capital-o-bar"], ["uBar", "u", "lower-o-bar"]]) {
				const root = store.queryByNameEnsured(name);
				assert.deepEqual(CvDecompose.get(root), [base, "hStrike"]);
				for (const key of ["standard", "diagonal-crossbar-rising", "diagonal-crossbar-falling"])
					assert.ok(!para.variants.primes.get(prime).variants.get(key).get(root), `${name}: unaffected by ${key}`);
			}
		}
});
