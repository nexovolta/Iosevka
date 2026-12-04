import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { buildGlyphs } from "@iosevka/font-glyphs";
import * as Geometry from "@iosevka/geometry";
import { AnyCv } from "@iosevka/glyph/relation";
import { getParametersT } from "../../../packages/font/src/param/index.mjs";
import { glyphPath } from "../../../packages/font/src/glyph-svg.mjs";

function crossings(glyph, contours, y) {
	const xs = [];
	for (const arc of contours.flat()) {
		let a = glyph.gizmo.unapply(arc.eval(0));
		for (let i = 1; i <= 128; i++) {
			const b = glyph.gizmo.unapply(arc.eval(i / 128));
			if ((a.y - y) * (b.y - y) < 0)
				xs.push(a.x + (b.x - a.x) * (y - a.y) / (b.y - a.y));
			a = b;
		}
	}
	return xs.sort((a, b) => a - b);
}

test("straight S retains its rounded terminals and complete loop", async () => {
	await Geometry.Init();
	const make = await getParametersT({ paramsDir: fileURLToPath(new URL("../../../params", import.meta.url)) });
	const names = [
		"s.topRoundedBottomRounded",
		"s.straightNeckTopRoundedBottomRounded",
		"sCurlyTail.topRoundedBottomRounded",
		"sCurlyTail.straightNeckTopRoundedBottomRounded",
	];
	for (const slope of ["upright", "italic"]) for (const weight of [120, 400, 900]) {
		const para = make({
			shape: { serifs: "sans", spacing: "normal", weight, width: 500, slope, slopeAngle: slope === "italic" ? 9.4 : 0 },
			menu: { family: "Straight S test", version: "34.9.0", width: 5, slope, weight },
			metricOverride: { xHeight: 518, cap: 693, sb: 64, archDepth: 192, smallArchDepth: 256, essRatio: 1.12 },
			featureControl: { noCvSs: true, noLigation: true },
		});

		const { glyphStore: store } = buildGlyphs(para, {
			blockIsNeeded: id => id === "Letter-Latin-S", glyphIsNeeded: name => names.includes(name),
		});
		const glyphs = names.map(name => store.queryByNameEnsured(name));
		const contours = glyphs.map(g => new Geometry.SimplifyGeometry(g.geometry, g.gizmo, true).toBezArcs());
		const label = `${slope} ${weight}`;
		for (const ratio of [0.07, 0.13, 0.22, 0.30]) {
			const y = para.xHeight * ratio;
			const expected = crossings(glyphs[2], contours[2], y);
			const actual = crossings(glyphs[3], contours[3], y);
			assert.ok(expected.length && actual.length, `${label}: missing loop at ${ratio}`);
			assert.ok(Math.abs(expected[0] - actual[0]) < 1, `${label}: loop boundary changed at ${ratio}`);
		}
		const terminalLevels = [para.shook - 2, para.shook - 0.1];
		if (para.shook > para.xHeight * 0.25 + 2)
			terminalLevels.push(para.xHeight * 0.25 - 0.1, para.xHeight * 0.25 + 0.1);
		for (const y of terminalLevels) {
			const expected = crossings(glyphs[0], contours[0], y);
			const actual = crossings(glyphs[1], contours[1], y);
			assert.ok(expected.length >= 2 && actual.length >= 2, `${label}: missing terminal`);
			assert.ok(expected.slice(0, 2).every((x, i) => Math.abs(x - actual[i]) < 0.5), `${label}: truncated terminal`);
		}
		for (const contour of contours[3]) for (let i = 0; i < contour.length; i++) {
			const a = contour[i].d, b = contour[(i + 1) % contour.length].a;
			assert.ok([a.x, a.y, b.x, b.y].every(Number.isFinite), `${label}: nonfinite loop`);
			assert.ok(Math.hypot(a.x - b.x, a.y - b.y) < 0.02, `${label}: open loop contour`);
		}
	}
});

test("reversed straight-neck S retains rounded terminals", async () => {
	await Geometry.Init();
	const make = await getParametersT({ paramsDir: fileURLToPath(new URL("../../../params", import.meta.url)) });
	const names = ["revS", "revs"].flatMap(name => [
		`${name}.topRoundedBottomRounded`, `${name}.straightNeckTopRoundedBottomRounded`,
	]);
	for (const slope of ["upright", "italic"]) for (const weight of [260, 530, 930]) {
		const para = make({
			shape: { serifs: "sans", spacing: "term", weight, width: 586, slope, slopeAngle: slope === "italic" ? 10 : 0 },
			menu: { family: "Straight tone-two test", version: "34.9.0", width: 5, slope, weight },
			metricOverride: { xHeight: 518, cap: 693, sb: weight === 260 ? 82 : weight === 530 ? 72 : 60, archDepth: 192, smallArchDepth: 256 },
			featureControl: { noCvSs: true, noLigation: true },
		});
		const { glyphStore: store } = buildGlyphs(para, {
			blockIsNeeded: id => id === "Letter-Latin-S", glyphIsNeeded: name => names.includes(name),
		});
		for (const [prefix, hook] of [["revS", para.hook], ["revs", para.shook]]) {
			const glyphs = ["topRoundedBottomRounded", "straightNeckTopRoundedBottomRounded"]
				.map(suffix => store.queryByNameEnsured(`${prefix}.${suffix}`));
			const contours = glyphs.map(g => new Geometry.SimplifyGeometry(g.geometry, g.gizmo, true).toBezArcs());
			const label = `${prefix} ${slope} ${weight}`;
			for (const contour of contours) assert.equal(contour.length, 1, `${label}: broken outline`);
			if (slope !== "italic") continue;
			const lowerLevel = hook + (prefix === "revS" ? (weight === 260 ? -0.08 : 0.01) : 0.08) * para.stroke;
			const edges = glyphs.map((glyph, i) => crossings(glyph, contours[i], lowerLevel));
			assert.ok(edges.every(edge => edge.length >= 4), `${label}: missing lower terminal`);
			for (const i of [1, 2])
				assert.ok(Math.abs(edges[0].at(-i) - edges[1].at(-i)) < 0.5, `${label}: rounded lower tip was clipped`);
			const top = prefix === "revS" ? para.cap : para.xHeight;
			const upper = glyphs.map((glyph, i) => crossings(glyph, contours[i], top - hook + 0.01 * para.stroke));
			assert.ok(upper.every(edge => edge.length >= 4), `${label}: missing upper terminal`);
			for (const i of [0, 1])
				assert.ok(Math.abs(upper[0][i] - upper[1][i]) < 0.5, `${label}: rounded upper tip was clipped`);
		}
	}
});

test("straight ᴤ follows s and joins a steeper S with an even vertical stem", async () => {
	await Geometry.Init();
	const make = await getParametersT({ paramsDir: fileURLToPath(new URL("../../../params", import.meta.url)) });
	const related = [
		"revS.straightNeckTopRoundedBottomRounded",
		"revs.straightNeckTopRoundedBottomRounded",
	];
	for (const slope of ["upright", "italic"]) for (const weight of [260, 530, 930]) {
		const para = make({
			shape: { serifs: "sans", spacing: "term", weight, width: 586, slope, slopeAngle: slope === "italic" ? 10 : 0 },
			menu: { family: "Straight spirant test", version: "34.9.0", width: 5, slope, weight },
			metricOverride: { xHeight: 518, cap: 693, ascender: 732, sb: weight === 260 ? 82 : weight === 530 ? 72 : 60, archDepth: 192, smallArchDepth: 256 },
			variants: { design: { s: "straight-neck-top-rounded-bottom-rounded" } },
			featureControl: { noCvSs: false, noLigation: true },
		});
		const { glyphStore: store } = buildGlyphs(para, {
			blockIsNeeded: id => ["Letter-Latin-S", "Letter-Cyrillic-Ze"].includes(id),
			glyphIsNeeded: name => name.startsWith("voicedLaryngealSpirant") || related.includes(name),
		});
		const label = `${slope} ${weight}`;
		const glyph = store.queryByNameEnsured("voicedLaryngealSpirant");
		const straight = store.queryByNameEnsured("voicedLaryngealSpirant.straightNeckTopRoundedBottomRounded");
		const curved = store.queryByNameEnsured("voicedLaryngealSpirant.topRoundedBottomRounded");
		assert.equal(glyphPath(glyph), glyphPath(straight), `${label}: straight s did not select straight ᴤ`);
		const alternate = para.variants.primes.get("s").variants.get("top-rounded-bottom-rounded");
		const relation = AnyCv.query(glyph).find(cv => cv.tag === alternate.tag && cv.rank === alternate.rank);
		assert.ok(relation, `${label}: missing curved-s feature relation`);
		assert.equal(glyphPath(store.queryByNameEnsured(relation.get(glyph))), glyphPath(curved),
			`${label}: curved s did not select the original ᴤ`);
		const contours = new Geometry.SimplifyGeometry(glyph.geometry, glyph.gizmo, true).toBezArcs();
		assert.equal(contours.length, 1, `${label}: ᴤ has a seam or broken contour`);

		const verticals = contours.flat().map(arc => [glyph.gizmo.unapply(arc.a), glyph.gizmo.unapply(arc.d)])
			.filter(([a, b]) => Math.abs(a.x - b.x) < 0.05 &&
				Math.min(a.y, b.y) < para.ascender / 2 && Math.max(a.y, b.y) > para.ascender / 2);
		assert.equal(verticals.length, 2, `${label}: missing vertical stem edges`);
		const cut = Math.min(...verticals.flatMap(([a, b]) => [a.y, b.y]));
		const height = 2 * cut;
		const shift = para.ascender - height;
		assert.ok(shift > 0 && shift < (para.ascender - para.xHeight) * 0.4, `${label}: vertical stem is too long`);
		const stemEdges = [0.2, 0.8].map(t => crossings(glyph, contours, height / 2 + t * shift));
		assert.ok(stemEdges.every(edges => edges.length === 2), `${label}: missing stem`);
		assert.ok(stemEdges[0].every((x, i) => Math.abs(x - stemEdges[1][i]) < 0.5),
			`${label}: uneven vertical stem`);
		const stemWidth = stemEdges[0][1] - stemEdges[0][0];
		const widthAt = y => {
			const edges = crossings(glyph, contours, y);
			assert.equal(edges.length, 2, `${label}: disconnected tapered diagonal`);
			return edges[1] - edges[0];
		};
		for (const [outer, inner] of [[0.45 * height, 0.49 * height], [0.55 * height + shift, 0.51 * height + shift]]) {
			assert.ok(widthAt(outer) > widthAt(inner) && widthAt(inner) > stemWidth,
				`${label}: diagonal does not taper towards the stem`);
		}
		for (const offset of [0, shift]) {
			const levels = offset ? [0.51, 0.5475, 0.585, 0.6225, 0.66] : [0.34, 0.3775, 0.415, 0.4525, 0.49];
			const slices = levels.map(level => crossings(glyph, contours, level * height + offset));
			assert.ok(slices.every(edges => edges.length === 2), `${label}: broken trapezoid`);
			for (let i = 1; i < slices.length - 1; i++) for (let side = 0; side < 2; side++) {
				const expected = slices[0][side] + (slices.at(-1)[side] - slices[0][side]) * i / (slices.length - 1);
				assert.ok(Math.abs(slices[i][side] - expected) < 0.2, `${label}: diagonal edge is not straight`);
			}
		}

		const measureDiagonal = (g, h) => {
			const arcs = new Geometry.SimplifyGeometry(g.geometry, g.gizmo, true).toBezArcs();
			const a = crossings(g, arcs, h * 0.36);
			const b = crossings(g, arcs, h * 0.40);
			assert.ok(a.length === 2 && b.length === 2, `${label}: missing diagonal`);
			return { width: a[1] - a[0], dxdy: (b[0] + b[1] - a[0] - a[1]) / (0.08 * h) };
		};
		const capital = measureDiagonal(store.queryByNameEnsured(related[0]), para.cap);
		const lower = measureDiagonal(store.queryByNameEnsured(related[1]), para.xHeight);
		const spirant = measureDiagonal(glyph, height);
		assert.ok(spirant.width < lower.width, `${label}: central stroke is too thick`);
		assert.ok(stemWidth < lower.width * 0.8, `${label}: vertical stem is too thick`);
		assert.ok(spirant.dxdy < lower.dxdy && spirant.dxdy > capital.dxdy,
			`${label}: diagonal is not between the lowercase and uppercase angles`);
		if (slope === "italic") {
			const source = store.queryByNameEnsured(related[0]);
			const sourceContours = new Geometry.SimplifyGeometry(source.geometry, source.gizmo, true).toBezArcs();
			for (const offset of [-0.08, -0.02, 0.03, 0.1]) {
				const y = para.hook + offset * para.stroke;
				const expected = crossings(source, sourceContours, y);
				const actual = crossings(glyph, contours, y);
				if (expected.length < 4) continue;
				assert.ok(actual.length >= 4, `${label}: missing rounded lower terminal at ${offset}`);
				for (const i of [1, 2])
					assert.ok(Math.abs(expected.at(-i) - actual.at(-i)) < 5, `${label}: lower terminal was clipped at ${offset}`);
			}
		}
		if (slope === "upright" && weight === 530) {
			for (const variant of para.variants.primes.get("s").variants.values()) {
				if (!variant.tag || !variant.selector.s) continue;
				const cv = AnyCv.query(glyph).find(item => item.tag === variant.tag && item.rank === variant.rank);
				assert.ok(cv, `${label}: missing feature for ${variant.name}`);
				const expected = `voicedLaryngealSpirant.${variant.selector.s}`;
				assert.equal(cv.get(glyph), expected,
					`${label}: incorrect shape for ${variant.selector.s}`);
			}
			const filter = glyph._m_dependencyManager.traverseDependencies([glyph]);
			const rebuilt = buildGlyphs(para, filter).glyphStore.queryByNameEnsured(glyph.identifier);
			assert.equal(glyphPath(rebuilt), glyphPath(glyph), `${label}: recursive build changed ᴤ`);

			const curvedPara = para.createFork(argv => { argv.variants.design.s = "top-rounded-bottom-rounded"; });
			const curvedStore = buildGlyphs(curvedPara, {
				blockIsNeeded: id => ["Letter-Latin-S", "Letter-Cyrillic-Ze"].includes(id),
				glyphIsNeeded: name => name.startsWith("voicedLaryngealSpirant"),
			}).glyphStore;
			const selectedCurved = curvedStore.queryByNameEnsured(glyph.identifier);
			assert.equal(glyphPath(selectedCurved), glyphPath(curved), `${label}: curved s changed the original ᴤ`);
			const curvedFilter = selectedCurved._m_dependencyManager.traverseDependencies([selectedCurved]);
			const rebuiltCurved = buildGlyphs(curvedPara, curvedFilter).glyphStore.queryByNameEnsured(glyph.identifier);
			assert.equal(glyphPath(rebuiltCurved), glyphPath(selectedCurved), `${label}: recursive build changed curved ᴤ`);
		}
	}
});

test("ᴤ terminals follow top and bottom s choices independently", async () => {
	await Geometry.Init();
	const make = await getParametersT({ paramsDir: fileURLToPath(new URL("../../../params", import.meta.url)) });
	const styles = ["Rounded", "Serifed", "InwardSerifed", "FlatHook", "CornerHook", "VerticalCut", "DiagonalCut"];
	const names = ["", "straightNeck"].flatMap(neck => styles.flatMap(top => styles.map(bottom =>
		`voicedLaryngealSpirant.${neck}${neck ? "Top" : "top"}${top}Bottom${bottom}`)));
	for (const slope of ["upright", "italic"]) for (const weight of [260, 530, 930]) {
		const para = make({
			shape: { serifs: "sans", spacing: "term", weight, width: 586, slope, slopeAngle: slope === "italic" ? 10 : 0 },
			menu: { family: "Spirant terminals test", version: "34.9.0", width: 5, slope, weight },
			metricOverride: { xHeight: 518, cap: 693, ascender: 732, sb: weight === 260 ? 82 : weight === 530 ? 72 : 60, archDepth: 192, smallArchDepth: 256 },
			featureControl: { noCvSs: true, noLigation: true },
		});
		const { glyphStore: store } = buildGlyphs(para, {
			blockIsNeeded: id => ["Letter-Latin-S", "Letter-Cyrillic-Ze"].includes(id),
			glyphIsNeeded: name => names.includes(name),
		});
		for (const neck of ["", "straightNeck"]) {
			const nameFor = (top, bottom) =>
				`voicedLaryngealSpirant.${neck}${neck ? "Top" : "top"}${top}Bottom${bottom}`;
			const slices = new Map();
			for (const top of styles) for (const bottom of styles) {
				const name = nameFor(top, bottom);
				const glyph = store.queryByNameEnsured(name);
				const contours = new Geometry.SimplifyGeometry(glyph.geometry, glyph.gizmo, true).toBezArcs();
				assert.equal(contours.length, 1, `${slope} ${weight} ${name}: disconnected outline`);
				slices.set(name, [0.05, 0.1, 0.15, 0.8, 0.85, 0.9, 0.95]
					.map(ratio => crossings(glyph, contours, ratio * para.ascender)));
			}
			for (const top of styles) for (const bottom of styles) {
				const actual = slices.get(nameFor(top, bottom));
				const topRef = slices.get(nameFor(top, "Rounded"));
				const bottomRef = slices.get(nameFor("Rounded", bottom));
				for (let i = 0; i < actual.length; i++) {
					const expected = i < 3 ? bottomRef[i] : topRef[i];
					assert.equal(actual[i].length, expected.length, `${slope} ${weight} ${neck} ${top} ${bottom} slice ${i}: terminal changed with opposite choice`);
					for (let j = 0; j < expected.length; j++)
						assert.ok(Math.abs(actual[i][j] - expected[j]) < 0.2,
							`${slope} ${weight} ${neck} ${top} ${bottom} slice ${i}: terminal changed with opposite choice`);
				}
			}
			const rounded = slices.get(nameFor("Rounded", "Rounded"));
			for (const style of styles.slice(1)) {
				for (const [top, bottom, indices] of [[style, "Rounded", [3, 4, 5, 6]], ["Rounded", style, [0, 1, 2]]]) {
					const changed = slices.get(nameFor(top, bottom));
					assert.ok(indices.some(i => changed[i].length !== rounded[i].length ||
						changed[i].some((x, j) => Math.abs(x - rounded[i][j]) > 1)),
					`${slope} ${weight} ${neck}: ${style} terminal did not change`);
				}
			}
		}
	}
});

test("straight ᴤ keeps connected hooks at narrow weight extremes", async () => {
	await Geometry.Init();
	const make = await getParametersT({ paramsDir: fileURLToPath(new URL("../../../params", import.meta.url)) });
	const styles = ["Rounded", "Serifed", "InwardSerifed", "FlatHook", "CornerHook", "VerticalCut", "DiagonalCut"];
	const names = styles.flatMap(style => [
		`voicedLaryngealSpirant.straightNeckTop${style}BottomRounded`,
		`voicedLaryngealSpirant.straightNeckTopRoundedBottom${style}`,
	]);
	for (const weight of [120, 900]) for (const slope of ["upright", "italic"]) {
		const para = make({
			shape: { serifs: "sans", spacing: "normal", weight, width: 350, slope, slopeAngle: slope === "italic" ? 9.4 : 0 },
			menu: { family: "Narrow spirant test", version: "34.9.0", width: 5, slope, weight },
			featureControl: { noCvSs: true, noLigation: true },
		});
		const { glyphStore: store } = buildGlyphs(para, {
			blockIsNeeded: id => ["Letter-Latin-S", "Letter-Cyrillic-Ze"].includes(id),
			glyphIsNeeded: name => names.includes(name),
		});
		for (const name of names) {
			const glyph = store.queryByNameEnsured(name);
			const contours = new Geometry.SimplifyGeometry(glyph.geometry, glyph.gizmo, true).toBezArcs();
			assert.equal(contours.length, 1, `${weight} ${slope} ${name}: disconnected outline`);
		}
	}
});
