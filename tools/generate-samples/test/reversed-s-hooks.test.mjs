import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { buildGlyphs } from "@iosevka/font-glyphs";
import * as Geometry from "@iosevka/geometry";
import { getParametersT } from "../../../packages/font/src/param/index.mjs";

const paramsDir = fileURLToPath(new URL("../../../params", import.meta.url));
const styles = ["Rounded", "FlatHook", "CornerHook", "Serifed", "InwardSerifed", "VerticalCut", "DiagonalCut"];

function crossings(glyph, contours, y) {
	const xs = [];
	for (const arc of contours.flat()) {
		let a = glyph.gizmo.unapply(arc.eval(0));
		for (let i = 1; i <= 128; i++) {
			const b = glyph.gizmo.unapply(arc.eval(i / 128));
			if ((a.y - y) * (b.y - y) < 0)
				xs.push(a.x + ((b.x - a.x) * (y - a.y)) / (b.y - a.y));
			a = b;
		}
	}
	return xs.sort((a, b) => a - b);
}

test("reversed S straight necks mirror S with independent terminals", async () => {
	await Geometry.Init();
	const make = await getParametersT({ paramsDir });
	const combinations = styles.flatMap((top) => styles.map((bottom) => [top, bottom]));
	const names = ["S", "s", "revS", "revs"].flatMap((name) =>
		combinations.flatMap(([topStyle, bottomStyle]) => [
			`${name}.top${topStyle}Bottom${bottomStyle}`,
			`${name}.straightNeckTop${topStyle}Bottom${bottomStyle}`,
		]),
	);
	for (const slope of ["upright", "italic"])
		for (const weight of [120, 400, 900]) {
			const para = make({
				shape: { serifs: "sans", spacing: "normal", weight, width: 500, slope, slopeAngle: slope === "italic" ? 9.4 : 0 },
				menu: { family: "Reversed S test", version: "34.9.0", width: 5, slope, weight },
				featureControl: { noCvSs: true, noLigation: true },
				metricOverride: { essRatio: 1 },
			});

			const { glyphStore: store } = buildGlyphs(para, {
				blockIsNeeded: (id) => id === "Letter-Latin-S",
				glyphIsNeeded: (id) => names.includes(id),
			});
			for (const [source, name, top, hook] of [["S", "revS", para.cap, para.hook], ["s", "revs", para.xHeight, para.shook]])
				for (const [topStyle, bottomStyle] of combinations) {
					const reversed = store.queryByNameEnsured(`${name}.straightNeckTop${topStyle}Bottom${bottomStyle}`);
					const reversedContours = new Geometry.SimplifyGeometry(reversed.geometry, reversed.gizmo, true).toBezArcs();
					const curved = store.queryByNameEnsured(`${source}.top${topStyle}Bottom${bottomStyle}`);
					const curvedContours = new Geometry.SimplifyGeometry(curved.geometry, curved.gizmo, true).toBezArcs();
					assert.equal(reversedContours.length, 1, `${slope} ${weight} ${name} ${topStyle}/${bottomStyle}: disconnected outline (source: ${curvedContours.length})`);
					for (const [y, straight, edge] of [[hook * 0.453, false, -1], [hook * 0.803, false, -1], [top * 0.501, true, null], [top - hook * 0.803, false, 0], [top - hook * 0.453, false, 0]]) {
						const nativeBottom = edge === -1 && bottomStyle === "Rounded";
						const original = store.queryByNameEnsured(`${nativeBottom ? name : source}.${straight ? "straightNeckTop" : "top"}${topStyle}Bottom${bottomStyle}`);
						const originalContours = new Geometry.SimplifyGeometry(original.geometry, original.gizmo, true).toBezArcs();
						const lines = [crossings(original, originalContours, y), crossings(reversed, reversedContours, y)];
						assert.ok(lines.every((line) => line.length >= 2), `${slope} ${weight} ${name} ${topStyle}/${bottomStyle}: missing outline at ${y} (${lines})`);
						const expected = nativeBottom ? lines[0] : lines[0].map((x) => original.advanceWidth - x).reverse();
						if (edge === null) {
							assert.equal(lines[1].length, expected.length, `${slope} ${weight} ${name}: diagonal outline differs`);
							assert.ok(expected.every((x, i) => Math.abs(x - lines[1][i]) < 3), `${slope} ${weight} ${name}: diagonal not mirrored`);
						} else {
							assert.ok(Math.abs(expected.at(edge) - lines[1].at(edge)) < 3, `${slope} ${weight} ${name} ${topStyle}/${bottomStyle}: missing terminal at ${y}`);
						}
					}
				}
		}
});

test("italic reversed S keeps its rounded lower terminal", async () => {
	await Geometry.Init();
	const make = await getParametersT({ paramsDir });
	for (const width of [400, 586])
		for (const weight of [260, 530, 930]) {
			const para = make({
				shape: { serifs: "sans", spacing: "term", weight, width, slope: "italic", slopeAngle: 10 },
				menu: { family: "Reversed S test", version: "34.9.0", width: 5, slope: "italic", weight },
				featureControl: { noCvSs: true, noLigation: true },
			});
			const names = ["revS", "revs"].flatMap((name) => [
				`${name}.topRoundedBottomRounded`,
				`${name}.straightNeckTopRoundedBottomRounded`,
			]);
			const { glyphStore: store } = buildGlyphs(para, {
				blockIsNeeded: (id) => id === "Letter-Latin-S",
				glyphIsNeeded: (id) => names.includes(id),
			});
			for (const [name, hook] of [["revS", para.hook], ["revs", para.shook]]) {
				const glyphs = ["top", "straightNeckTop"].map((prefix) =>
					store.queryByNameEnsured(`${name}.${prefix}RoundedBottomRounded`),
				);
				const contours = glyphs.map((g) => new Geometry.SimplifyGeometry(g.geometry, g.gizmo, true).toBezArcs());
				assert.equal(contours[1].length, 1, `${width} ${weight} ${name}: disconnected outline`);
				let checked = 0;
				for (const y of [0.5 * hook, 0.75 * hook, hook - 0.08 * para.stroke, hook + 0.01 * para.stroke, hook + 0.08 * para.stroke]) {
					const lines = glyphs.map((g, i) =>
						crossings(g, contours[i], y).filter((x) => x > g.advanceWidth / 2 + 0.1),
					);
					if (!lines[0].length) continue;
					checked++;
					assert.equal(lines[1].length, lines[0].length, `${width} ${weight} ${name}: missing rounded terminal`);
					assert.ok(lines[0].every((x, i) => Math.abs(x - lines[1][i]) < 0.5), `${width} ${weight} ${name}: clipped rounded terminal`);
				}
				assert.ok(checked, `${width} ${weight} ${name}: no terminal slice measured`);
			}
		}
});
