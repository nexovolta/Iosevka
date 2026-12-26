import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import * as Toml from "@iarna/toml";
import { buildGlyphs } from "@iosevka/font-glyphs";
import * as Geometry from "@iosevka/geometry";
import { AnyCv } from "@iosevka/glyph/relation";
import { parse } from "@iosevka/param/variant";
import { glyphPath } from "../src/glyph-svg.mjs";
import { getParametersT } from "../src/param/index.mjs";

await Geometry.Init();
const paramsDir = fileURLToPath(new URL("../../../params", import.meta.url));
const make = await getParametersT({ paramsDir });
const em = parse(
	Toml.parse(readFileSync(new URL("../../../params/variants.toml", import.meta.url), "utf8")),
).primes.get("cyrl-em");

function parameters(weight, slope, variant, noCvSs = true, serifs = "sans", spacing = "term") {
	return make({
		shape: {
			serifs,
			spacing,
			weight,
			width: 500,
			slope,
			slopeAngle: slope === "italic" ? 9.4 : 0,
		},
		menu: { family: "Em test", version: "34.9.0", width: 5, slope, weight },
		variants: { design: { "cyrl-em": variant } },
		featureControl: { noCvSs, noLigation: true },
	});
}

function build(para) {
	return buildGlyphs(para, {
		blockIsNeeded: id => id === "Letter-Latin-Upper-M",
		glyphIsNeeded: name => /^cyrl\/(?:em(?:Tail|Soft)?|enghe\/ghe)(?:[./]|$)/.test(name),
	}).glyphStore;
}

test("left tails append variants without changing existing ranks", () => {
	let rank = 0;
	for (const side of ["", "slanted-sides-"]) {
		for (const body of ["", "vertical-middle-"]) {
			const middles = body
				? ["hanging", "flat-bottom", "almost-flat-bottom"]
				: ["hanging", "flat-bottom", "almost-flat-bottom", "yshaped", "yshaped-almost-flat"];
			for (const middle of middles) {
				for (const tail of side ? [""] : ["", "tailed-"]) {
					for (const serif of ["serifless", "motion-serifed", "serifed"]) {
						const base = `${side}${body}${middle}-${tail}${serif}`;
						const variant = em.variants.get(base);
						const left = em.variants.get(`${side}${body}${middle}-${tail}leftward-tailed-${serif}`);
						assert.equal(variant.rank, ++rank, base);
						assert.ok(left.rank > 72, base);
						assert.match(left.selector["cyrl/em"], /LeftwardTail/);
						assert.match(left.selector["cyrl/emSoft"], /LeftwardTail/);
					}
				}
			}
		}
	}
	assert.equal(rank, 72);
});

for (const [serifs, spacing] of [["sans", "term"], ["slab", "quasi-proportional"]]) {
	for (const weight of [120, 420, 920]) {
		for (const slope of ["upright", "italic"]) {
			test(`all left-tail combinations build at ${weight} ${slope} ${serifs} ${spacing}`, () => {
				const store = build(parameters(weight, slope, "hanging-leftward-tailed-serifless", true, serifs, spacing));
				for (const [key, variant] of em.variants) {
					if (!key.includes("leftward-tailed")) continue;
					for (const selector of ["cyrl/em", "cyrl/emSoft"]) {
						const glyph = store.queryByNameEnsured(`${selector}.${variant.selector[selector]}`);
						const contours = new Geometry.SimplifyGeometry(glyph.geometry, glyph.gizmo, true).toContours();
						assert.ok(contours.length, `${key}: ${selector}`);
						assert.ok(
							contours.flat().every(p => Number.isFinite(p.x) && Number.isFinite(p.y)),
							`${key}: ${selector}`,
						);
					}
				}
			});
		}
	}
}

test("Unicode em and soft em select left tails independently of the right tail", () => {
	for (const variant of [
		"hanging-leftward-tailed-serifless",
		"hanging-tailed-leftward-tailed-serifed",
		"slanted-sides-vertical-middle-flat-bottom-leftward-tailed-motion-serifed",
	]) {
		const para = parameters(420, "italic", variant, false);
		const store = build(para);
		const selection = em.variants.get(variant);
		const glyph = store.queryByUnicodeEnsured(0x43c);
		assert.equal(glyphPath(glyph), glyphPath(store.queryByNameEnsured(`cyrl/em.${selection.selector["cyrl/em"]}`)));
		const soft = store.queryByUnicodeEnsured(0xa667);
		assert.equal(glyphPath(soft), glyphPath(store.queryByNameEnsured(`cyrl/emSoft.${selection.selector["cyrl/emSoft"]}`)));
		assert.notEqual(
			glyphPath(soft),
			glyphPath(build(parameters(420, "italic", variant.replace("-leftward-tailed", ""))).queryByUnicodeEnsured(0xa667)),
		);
		for (const cp of [0x43c, 0x4ce, 0xa667]) {
			const base = store.queryByUnicodeEnsured(cp);
			const cv = AnyCv.query(base).find(gr => gr.tag === selection.tag && gr.rank === selection.rank);
			assert.ok(cv, `${variant}: U+${cp.toString(16)}`);
			store.queryByNameEnsured(cv.get(base));
		}
	}
});
