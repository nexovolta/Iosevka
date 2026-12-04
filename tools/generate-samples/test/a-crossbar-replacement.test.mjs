import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { buildGlyphs } from "@iosevka/font-glyphs";
import * as Geom from "@iosevka/geometry";
import { getParametersT } from "../../../packages/font/src/param/index.mjs";

const paramsDir = fileURLToPath(new URL("../../../params", import.meta.url));
const suffixes = ["", "DiagonalBar", "DiagonalBarFalling", "CurvedBarRising", "CurvedBarFalling"];
const families = ["a.doubleStoreySerifless", "ae/a.doubleStoreySerifless", "reva.doubleStoreySerifless"];
const names = families.flatMap(family => suffixes.map(suffix => family + suffix));

function crossings(glyph, contours, y) {
	const result = [];
	for (const contour of contours) for (const arc of contour) {
		let a = glyph.gizmo.unapply(arc.eval(0));
		for (let i = 1; i <= 80; i++) {
			const b = glyph.gizmo.unapply(arc.eval(i / 80));
			if ((a.y <= y && b.y > y) || (b.y <= y && a.y > y))
				result.push(a.x + (b.x - a.x) * (y - a.y) / (b.y - a.y));
			a = b;
		}
	}
	return result.sort((a, b) => a - b);
}

function verticalCrossings(glyph, contours, x) {
	const result = [];
	for (const contour of contours) for (const arc of contour) {
		let a = glyph.gizmo.unapply(arc.eval(0));
		for (let i = 1; i <= 80; i++) {
			const b = glyph.gizmo.unapply(arc.eval(i / 80));
			if ((a.x <= x && b.x > x) || (b.x <= x && a.x > x))
				result.push(a.y + (b.y - a.y) * (x - a.x) / (b.x - a.x));
			a = b;
		}
	}
	return result.sort((a, b) => a - b);
}

test("replacement a bars preserve the lower bowl and its counter", async () => {
	await Geom.Init();
	const make = await getParametersT({ paramsDir });
	for (const slope of ["upright", "italic"]) for (const weight of [260, 530, 930]) {
		const para = make({
			shape: { serifs: "sans", spacing: "term", weight, width: 586, slope, slopeAngle: slope === "italic" ? 10 : 0 },
			menu: { family: "A crossbar test", version: "34.9.0", width: 5, slope, weight },
			featureControl: { noCvSs: true, noLigation: true },
			metricOverride: { xHeight: 518, cap: 693, descender: -186, sb: weight === 260 ? 82 : weight === 530 ? 72 : 60, archDepth: 192, smallArchDepth: 256 },
		});
		const { glyphStore } = buildGlyphs(para, {
			blockIsNeeded: id => ["Letter-Latin-Lower-A", "Letter-Latin-Lower-AE-OE"].includes(id),
			glyphIsNeeded: name => names.includes(name),
		});
		for (const family of families) {
			const flat = glyphStore.queryByNameEnsured(family);
			const flatContours = new Geom.SimplifyGeometry(flat.geometry, flat.gizmo, true).toBezArcs();
			for (const suffix of suffixes.slice(1)) {
				const name = family + suffix;
				const glyph = glyphStore.queryByNameEnsured(name);
				const contours = new Geom.SimplifyGeometry(glyph.geometry, glyph.gizmo, true).toBezArcs();
				assert.equal(contours.length, flatContours.length, `${name}, ${weight} ${slope}: missing or extra contour`);
				for (const y of [0.1 * para.xHeight, 0.18 * para.xHeight]) {
					const expected = crossings(flat, flatContours, y);
					const actual = crossings(glyph, contours, y);
					assert.equal(actual.length, expected.length, `${name}, ${weight} ${slope}: bowl crossings`);
					for (let i = 0; i < expected.length; i++)
						assert.ok(Math.abs(actual[i] - expected[i]) < 0.5, `${name}, ${weight} ${slope}: bowl changed at y=${y}`);
				}
			}
		}
	}
});

test("a crossbars rise or fall and taper toward the stem", async () => {
	await Geom.Init();
	const make = await getParametersT({ paramsDir });
	for (const slope of ["upright", "italic"]) {
		const para = make({
			shape: { serifs: "sans", spacing: "term", weight: 530, width: 586, slope, slopeAngle: slope === "italic" ? 10 : 0 },
			menu: { family: "A crossbar test", version: "34.9.0", width: 5, slope, weight: 530 },
			featureControl: { noCvSs: true, noLigation: true },
			metricOverride: { xHeight: 518, cap: 693, descender: -186, sb: 72, archDepth: 192, smallArchDepth: 256 },
		});
		const { glyphStore } = buildGlyphs(para, {
			blockIsNeeded: id => id === "Letter-Latin-Lower-A",
			glyphIsNeeded: name => names.includes(name),
		});
		for (const suffix of suffixes.slice(1)) {
			const name = families[0] + suffix;
			const glyph = glyphStore.queryByNameEnsured(name);
			const contours = new Geom.SimplifyGeometry(glyph.geometry, glyph.gizmo, true).toBezArcs();
			const slices = [300, 350, 400].map(x => {
				const ys = verticalCrossings(glyph, contours, x).filter(y => y > 0.38 * para.xHeight && y < 0.7 * para.xHeight);
				assert.equal(ys.length, 2, `${name}, ${slope}: unexpected flat bar or gap at x=${x}`);
				return ys;
			});
			const [left, middle, right] = slices;
			assert.ok(right[1] - right[0] < left[1] - left[0], `${name}, ${slope}: bar does not taper`);
			assert.ok(suffix.endsWith("Falling") ? right[1] < left[1] : right[1] > left[1], `${name}, ${slope}: incorrect direction`);
			const bend = Math.abs(middle[1] - (left[1] + right[1]) / 2);
			assert.ok(suffix.startsWith("Curved") ? bend > 0.5 : bend < 0.2, `${name}, ${slope}: unexpected bar profile`);
		}
	}
});

test("narrow and heavy a-digraph bowls have no stray seams", async () => {
	await Geom.Init();
	const make = await getParametersT({ paramsDir });
	for (const [spacing, width, slope, weight] of [
		["term", 400, "italic", 400],
		["quasi-proportional", 700, "upright", 920],
	]) {
		const para = make({
			shape: { serifs: "sans", spacing, width, slope, weight, slopeAngle: slope === "italic" ? 10 : 0 },
			menu: { family: "A crossbar test", version: "34.9.0", width: 5, slope, weight },
			featureControl: { noCvSs: true, noLigation: true },
		});
		const family = "ae/a.doubleStoreySerifless";
		const { glyphStore } = buildGlyphs(para, {
			blockIsNeeded: id => id === "Letter-Latin-Lower-AE-OE",
			glyphIsNeeded: name => suffixes.some(suffix => name === family + suffix),
		});
		const contourBounds = name => {
			const glyph = glyphStore.queryByNameEnsured(name);
			return new Geom.SimplifyGeometry(glyph.geometry, glyph.gizmo, true).toBezArcs().map(contour => {
				const xs = contour.flatMap(arc => [arc.a, arc.b, arc.c, arc.d].map(point => glyph.gizmo.unapply(point).x));
				return [Math.min(...xs), Math.max(...xs)];
			}).sort((a, b) => (a[1] - a[0]) - (b[1] - b[0]));
		};
		const flat = contourBounds(family);
		assert.equal(flat.length, 2, `${spacing} ${width} ${slope} ${weight}: expected a bowl counter`);
		for (const suffix of suffixes.slice(1)) {
			const bounds = contourBounds(family + suffix);
			assert.equal(bounds.length, flat.length, `${family + suffix}: stray contour or open counter`);
			assert.ok(bounds[0][1] <= flat[0][1] + 0.1, `${family + suffix}: counter extends into the stem`);
		}
	}
});
