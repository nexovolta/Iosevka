import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { buildGlyphs } from "@iosevka/font-glyphs";
import * as Geometry from "@iosevka/geometry";
import { AnyCv, LocalizedForm } from "@iosevka/glyph/relation";
import { getParametersT } from "../src/param/index.mjs";
import { glyphPath } from "../src/glyph-svg.mjs";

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

function parameters(spacing, slope, weight, design = {}, enableCv = false) {
	return make({
		shape: { serifs: "sans", slope, slopeAngle: slope === "italic" ? 10 : 0, spacing, weight, width: 500 },
		menu: { family: "Phonetic regression", version: "34.9.0", width: 5, slope, weight },
		variants: { design },
		featureControl: { noCvSs: !enableCv, noLigation: true },
	});
}

test("phonetic d components follow all d selector choices", () => {
	const para = parameters("term", "upright", 420);
	const store = buildGlyphs(para, {
		blockIsNeeded: id => id === "Letter-Latin-Lower-D",
		glyphIsNeeded: id => /^d(?:\/phoneticLeft[12Z])?(?:\.|$)/.test(id),
	}).glyphStore;
	for (const [key, variant] of para.variants.primes.get("d").variants) {
		const suffix = variant.selector.d;
		assert.equal(variant.selector["d/phoneticLeft"], suffix, key);
		assert.ok(store.queryByName(`d/phoneticLeftZ.${suffix}`), key);
		assert.ok(store.queryByName(`d/phoneticLeft2.${suffix}`), key);
	}
});

test("phonetic d-z and d-ezh connect at the top", () => {
	for (const slope of ["upright", "italic"]) for (const weight of [120, 420, 920]) {
		const para = parameters("term", slope, weight);
		const store = buildGlyphs(para, {
			blockIsNeeded: id => ["Letter-Latin-Lower-D", "Letter-Latin-Z", "Letter-Latin-Ezh", "Autobuild-Pnonetic-Ligatures", "Mark-Overlay"].includes(id),
			glyphIsNeeded: id => /^(?:antiSlashOver|barOver|d(?:$|\/|\.)|z(?:$|\/|\.)|ezh(?:$|\/|\.)|phonetic2\{(?:675|676)\}|\.phonetic-ligature-)/.test(id),
		}, true).glyphStore;
		for (const cp of [0x2a3, 0x2a4]) {
			const refs = store.queryByUnicodeEnsured(cp).geometry.toReferences();
			assert.equal(refs.length, 2);
			const y = para.xHeight - Math.min(5, para.stroke * 0.1);
			const left = crossings(refs[0].glyph, y);
			const right = crossings(refs[1].glyph, y);
			assert.ok(left.length && right.length, `${slope} ${weight} U+${cp.toString(16)}`);
			assert.ok(left[left.length - 1] + refs[0].x >= right[0] + refs[1].x - 1, `${slope} ${weight} U+${cp.toString(16)}`);
		}
	}
});

test("cursive z uses straight z and ezh forms in d and l ligatures", () => {
	const ids = [0x26e, 0x1df05, 0x1df67, 0x2a3, 0x2a4, 0x2a5, 0x2ab, 0xab66, 0x1df12, 0x1df19, 0x1df20, 0x1df21, 0x1df2b, 0x1df2e,
		0x10787, 0x10789, 0x1078a, 0x10788, 0x1079a, 0x1dfe0, 0x1dfe1];
	const filter = {
		blockIsNeeded: id => ["Letter-Latin-Lower-D", "Letter-Latin-Lower-I", "Letter-Latin-Z", "Letter-Latin-Ezh", "Autobuild-Pnonetic-Ligatures", "Mark-Overlay"].includes(id),
		glyphIsNeeded: id => ids.some(cp => id.startsWith(`phonetic2{${cp}}`) || id.startsWith(`phoneticSuperscript{${cp}}`)) ||
			/^(?:antiSlashOver|barOver|d(?:$|\/|\.)|l(?:$|\/|\.)|z|ezh|lezh|\.phonetic-ligature-)/.test(id),
	};
	for (const slope of ["upright", "italic"]) for (const weight of [120, 420, 920]) {
		const stores = ["straight-serifless", "cursive"].map(z => buildGlyphs(
			parameters("term", slope, weight, { z, "lower-ezh": "cursive-corner-hooked-serifless" }),
			filter, true,
		).glyphStore);
		for (const cp of ids) {
			assert.equal(glyphPath(stores[0].queryByUnicodeEnsured(cp)), glyphPath(stores[1].queryByUnicodeEnsured(cp)),
				`${slope} ${weight} U+${cp.toString(16)}`);
		}
		if (slope === "upright" && weight === 120) {
			for (const cp of [0x7a]) {
				assert.notEqual(glyphPath(stores[0].queryByUnicodeEnsured(cp)), glyphPath(stores[1].queryByUnicodeEnsured(cp)),
					`standalone U+${cp.toString(16)} should retain its selected form`);
			}
			const withoutHook = buildGlyphs(
				parameters("term", slope, weight, { z: "cursive", "lower-ezh": "cursive-serifless-serifless" }),
				filter, true,
			).glyphStore;
			assert.notEqual(glyphPath(stores[1].queryByUnicodeEnsured(0x2a4)), glyphPath(withoutHook.queryByUnicodeEnsured(0x2a4)),
				"phonetic ezh should retain the selected lower hook");
		}
	}
});

test("ezh and lezh joins retain live ezh hook selectors", () => {
	const para = parameters("term", "upright", 420, { z: "cursive", "lower-ezh": "cursive-serifless-serifless" }, true);
	const ids = [0x26e, 0x2a4, 0x1df12, 0x1df20];
	const store = buildGlyphs(para, {
		blockIsNeeded: id => ["Letter-Latin-Lower-D", "Letter-Latin-Lower-I", "Letter-Latin-Z", "Letter-Latin-Ezh", "Autobuild-Pnonetic-Ligatures", "Mark-Overlay"].includes(id),
		glyphIsNeeded: id => ids.some(cp => id.startsWith(`phonetic2{${cp}}`)) ||
			/^(?:antiSlashOver|barOver|d(?:$|\/|\.)|l(?:$|\/|\.)|z|ezh|lezh|\.phonetic-ligature-)/.test(id),
	}, true).glyphStore;
	const tag = para.variants.primes.get("lower-ezh").tag;
	for (const cp of ids) {
		const glyph = store.queryByUnicodeEnsured(cp);
		const alternatives = AnyCv.query(glyph).filter(gr => gr.tag === tag)
			.map(gr => store.queryByName(gr.get(glyph))).filter(Boolean);
		assert.ok(alternatives.some(alt => glyphPath(alt) !== glyphPath(glyph)), `U+${cp.toString(16)}`);
	}
});

test("phonetic t crossbar stops at standard and phonotypic theta outlines", () => {
	const filter = {
		blockIsNeeded: id => ["Letter-Latin-Lower-T", "Letter-Greek-Lower-Theta", "Autobuild-Pnonetic-Ligatures", "Mark-Overlay"].includes(id),
		glyphIsNeeded: id => /^(?:antiSlashOver|barOver|t(?:$|\/|\.)|grek\/theta|phonetic2\{122660\}|\.phonetic-ligature-)/.test(id),
	};
	for (const spacing of ["term", "quasi-proportional"]) for (const slope of ["upright", "italic"]) for (const weight of [120, 420, 920]) for (const theta of ["capsule", "oval", "diamond", "cursive"]) {
		const para = parameters(spacing, slope, weight, { "lower-theta": theta });
		const store = buildGlyphs(para, filter, true).glyphStore;
		const original = store.queryByUnicodeEnsured(0x1df24);
		const phonotypic = store.queryByNameEnsured(LocalizedForm.PTMN.get(original));
		for (const glyph of [original, phonotypic]) {
			const refs = glyph.geometry.toReferences();
			assert.equal(refs.length, 2);
			for (const fraction of [0.1, 0.3, 0.5, 0.7, 0.9]) {
				const y = para.xHeight - fraction * para.stroke;
				const left = crossings(refs[0].glyph, y);
				const right = crossings(refs[1].glyph, y);
				const label = `${spacing} ${slope} ${weight} ${theta} ${glyph.identifier}`;
				assert.ok(left.length && right.length >= 2, label);
				const gap = right[0] + refs[1].x - left[left.length - 1] - refs[0].x;
				assert.ok(Math.abs(gap) < 3, `${label}: gap/overlap ${gap}`);
			}
		}
	}
});

test("phonetic ts and tc crossbars stop at the right-hand outline", () => {
	const ids = [0x2a6, 0x2a8, 0xab67, 0x1df38, 0x107ac, 0x107ab, 0x107ad];
	const filter = {
		blockIsNeeded: id => ["Letter-Latin-Lower-T", "Letter-Latin-S", "Letter-Latin-C", "Autobuild-Pnonetic-Ligatures", "Mark-Overlay"].includes(id),
		glyphIsNeeded: id => ids.some(cp => id.startsWith(`phonetic2{${cp}}`) || id.startsWith(`phoneticSuperscript{${cp}}`)) ||
			/^(?:antiSlashOver|barOver|t(?:$|\/|\.)|s(?:$|\/|\.|RTail|PalatalHook)|c(?:$|\/|\.|CurlyTail)|\.phonetic-ligature-)/.test(id),
	};
	for (const spacing of ["term", "quasi-proportional"]) for (const slope of ["upright", "italic"]) for (const weight of [120, 420, 920]) for (const design of [
		{ s: "top-rounded-bottom-rounded", c: "serifless" },
		{ s: "straight-neck-top-flat-hooked-bottom-rounded", c: "corner-hooked" },
	]) {
		const para = parameters(spacing, slope, weight, design);
		const store = buildGlyphs(para, filter, true).glyphStore;
		for (const cp of ids) {
			const glyph = store.queryByUnicodeEnsured(cp);
			const refs = glyph.geometry.toReferences();
			assert.equal(refs.length, 2);
			const superscript = cp >= 0x10700 && cp <= 0x107ff;
			const scale = superscript ? 0.7 : 1;
			const top = superscript ? 0.7 * para.xHeight + 0.3 * para.cap + para.accentStackOffset / 2 : para.xHeight;
			for (const fraction of [0.1, 0.3, 0.5, 0.7, 0.9]) {
				const y = top - fraction * para.stroke * scale;
				const left = crossings(refs[0].glyph, y);
				const right = crossings(refs[1].glyph, y);
				const label = `${spacing} ${slope} ${weight} ${JSON.stringify(design)} U+${cp.toString(16)}`;
				assert.ok(left.length && right.length >= 2, label);
				const gap = right[0] + refs[1].x - left[left.length - 1] - refs[0].x;
				assert.ok(Math.abs(gap) < 3, `${label}: gap/overlap ${gap}`);
			}
		}
	}
});
