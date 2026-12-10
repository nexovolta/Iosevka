import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { buildGlyphs } from "@iosevka/font-glyphs";
import * as Geometry from "@iosevka/geometry";
import { AnyCv, MathSansSerif } from "@iosevka/glyph/relation";
import { getParametersT } from "../src/param/index.mjs";
import { glyphPath } from "../src/glyph-svg.mjs";

await Geometry.Init();
const make = await getParametersT({ paramsDir: fileURLToPath(new URL("../../../params", import.meta.url)) });
const filter = {
	blockIsNeeded: id => ["Letter-Latin-W", "Letter-Latin-Anglicana-W", "Letter-Latin-Lower-H"].includes(id),
	glyphIsNeeded: id => /^(?:W|w|smcpW|ww|turnw|cyrl\/(?:We|we)|currency\/wonSign|latn\/wh|AnglicanaW|anglicanaW)/.test(id),
};
const mainFilter = {
	blockIsNeeded: id => id === "Letter-Latin-W",
	glyphIsNeeded: id => /^(?:W|w)/.test(id),
};
function parameters(variant, slope, weight, spacing = "term", enableCv = false) {
	return make({
		shape: { serifs: "sans", slope, slopeAngle: slope === "italic" ? 10 : 0, spacing, weight, width: 500 },
		menu: { family: "Square bottom W", version: "34.9.0", width: 5, slope, weight },
		variants: { design: { "capital-w": variant, w: variant } },
		featureControl: { noCvSs: !enableCv, noLigation: true },
	});
}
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
function verticalCrossings(glyph, x) {
	const ys = [];
	for (const contour of new Geometry.SimplifyGeometry(glyph.geometry, glyph.gizmo, true).toBezArcs()) {
		for (const arc of contour) {
			let a = glyph.gizmo.unapply(arc.eval(0));
			for (let k = 1; k <= 120; k++) {
				const b = glyph.gizmo.unapply(arc.eval(k / 120));
				if ((a.x <= x && b.x > x) || (b.x <= x && a.x > x))
					ys.push(a.y + (b.y - a.y) * (x - a.x) / (b.x - a.x));
				a = b;
			}
		}
	}
	return ys.sort((a, b) => a - b);
}

test("Anglicana W follows casual and square-bottom W variants without losing its counter", () => {
	const contourInfo = contour => {
		const points = contour.flatMap(arc => Array.from({ length: 20 }, (_, i) => arc.eval(i / 20)));
		const area = Math.abs(points.reduce((sum, p, i) => {
			const q = points[(i + 1) % points.length];
			return sum + p.x * q.y - q.x * p.y;
		}, 0) / 2);
		return { points, area };
	};
	for (const spacing of ["term", "quasi-proportional"]) for (const slope of ["upright", "italic"]) for (const weight of [120, 200, 300, 420, 520, 640, 720, 820, 920]) {
		const para = parameters("straight-serifless", slope, weight, spacing);
		const store = buildGlyphs(para, {
			blockIsNeeded: id => id === "Letter-Latin-Anglicana-W",
			glyphIsNeeded: id => /^(?:AnglicanaW|anglicanaW)/.test(id),
		}).glyphStore;
		// Compare tiny alpha-ze artifacts with the pre-existing straight form.
		const tinyLimit = Math.min(0.01, para.stroke ** 2 * 1e-6);
		const referenceTiny = new Map(["AnglicanaW", "anglicanaW"].map(prefix => {
			const ref = store.queryByNameEnsured(`${prefix}.straightSerifless`);
			const contours = new Geometry.SimplifyGeometry(ref.geometry, ref.gizmo, true).toBezArcs();
			return [prefix, contours.map(contourInfo).filter(info => info.area < tinyLimit)];
		}));
		for (const body of ["casual", "squareBottom", "squareBottomCurly"]) for (const serif of ["Serifless", "MotionSerifed", "Serifed", "TopRightMotionSerifed", "BilateralMotionSerifed", ...(body === "casual" ? ["TopLeftSerifed"] : [])]) {
			for (const prefix of ["AnglicanaW", "anglicanaW"]) {
				const glyph = store.queryByNameEnsured(`${prefix}.${body}${serif}`);
				const paths = new Geometry.SimplifyGeometry(glyph.geometry, glyph.gizmo, true).toBezArcs();
				const label = `${spacing} ${slope} ${weight} ${prefix}.${body}${serif}`;
				const info = paths.map(contourInfo);
				assert.ok(info.every(c => c.points.every(p => Number.isFinite(p.x) && Number.isFinite(p.y))), `${label}: non-finite outline`);
				const tiny = info.filter(c => c.area < tinyLimit);
				const refTiny = referenceTiny.get(prefix);
				assert.equal(tiny.length, refTiny.length, `${label}: unexpected degenerate contour`);
				for (const [i, c] of tiny.entries()) {
					assert.ok(Math.hypot(c.points[0].x - refTiny[i].points[0].x, c.points[0].y - refTiny[i].points[0].y) < 0.05 * para.stroke, `${label}: new degenerate contour`);
				}
				const significant = info.filter(c => c.area >= tinyLimit);
				assert.equal(significant.length, 2, `${label}: disconnected stroke or closed counter`);
				assert.ok(significant.every(c => c.area > para.stroke ** 2 * 0.05), `${label}: hairline contour`);
			}
		}
		for (const prefix of ["AnglicanaW", "anglicanaW"]) for (const body of ["squareBottom", "squareBottomCurly"]) {
			const paths = ["ShortStem", "AlmostFlatTop", "FlatTop"].map(height =>
				glyphPath(store.queryByNameEnsured(`${prefix}.${body}${height}Serifless`)));
			assert.equal(new Set(paths).size, 1, `${spacing} ${slope} ${weight} ${prefix}.${body}: middle stem was not removed`);
		}
	}
});

test("Anglicana variants retain the selected left stroke and its serifs", () => {
	const referencePara = parameters("straight-serifless", "upright", 420);
	const reference = buildGlyphs(referencePara, filter).glyphStore;
	for (const body of ["casual", "square-bottom", "square-bottom-curly"]) {
		const suffixes = ["serifless", "motion-serifed", "serifed", "top-right-motion-serifed", "bilateral-motion-serifed"];
		if (body === "casual") suffixes.push("top-left-serifed");
		const stores = new Map(suffixes.map(serif => [serif, buildGlyphs(parameters(`${body}-${serif}`, "upright", 420, "term", true), filter).glyphStore]));
		for (const [cp, prime] of [[0xa7c2, "capital-w"], [0xa7c3, "w"]]) {
			const plain = stores.get("serifless").queryByUnicodeEnsured(cp);
			const motion = stores.get("motion-serifed").queryByUnicodeEnsured(cp);
			const top = cp === 0xa7c2 ? referencePara.cap : referencePara.xHeight;
			for (const height of [0.25, 0.5, 0.75]) {
				const right = crossings(plain, height * top).slice(-2);
				const refRight = crossings(reference.queryByUnicodeEnsured(cp), height * top).slice(-2);
				assert.equal(right.length, 2, `${body} U+${cp.toString(16)} right component`);
				assert.ok(right.every((x, i) => Math.abs(x - refRight[i]) < 0.1), `${body} U+${cp.toString(16)} alpha-ze changed`);
			}
			assert.notEqual(glyphPath(plain), glyphPath(motion), `${body} U+${cp.toString(16)} left motion serif`);
			assert.notEqual(glyphPath(plain), glyphPath(stores.get("serifed").queryByUnicodeEnsured(cp)), `${body} U+${cp.toString(16)} left full serif`);
			assert.equal(glyphPath(plain), glyphPath(stores.get("top-right-motion-serifed").queryByUnicodeEnsured(cp)), `${body} U+${cp.toString(16)} right serif must not alter ze`);
			assert.equal(glyphPath(motion), glyphPath(stores.get("bilateral-motion-serifed").queryByUnicodeEnsured(cp)), `${body} U+${cp.toString(16)} bilateral retains left serif`);
			if (body === "casual") assert.notEqual(glyphPath(plain), glyphPath(stores.get("top-left-serifed").queryByUnicodeEnsured(cp)), `${body} U+${cp.toString(16)} top-left serif`);
			const para = parameters(`${body}-serifless`, "upright", 420, "term", true);
			const variant = para.variants.primes.get(prime);
			const cv = AnyCv.query(plain).find(gr => gr.tag === variant.tag && gr.rank === variant.variants.get(`${body}-serifed`).rank);
			const alt = cv && stores.get("serifless").queryByName(cv.get(plain));
			assert.ok(alt && glyphPath(alt) === glyphPath(stores.get("serifed").queryByUnicodeEnsured(cp)), `${body} U+${cp.toString(16)} live variant`);
		}
	}
	for (const cp of [0xa7c2, 0xa7c3]) {
		const paths = ["straight", "casual", "square-bottom", "square-bottom-curly"].map(body =>
			glyphPath(buildGlyphs(parameters(`${body}-serifless`, "upright", 420), filter).glyphStore.queryByUnicodeEnsured(cp)));
		assert.equal(new Set(paths).size, paths.length, `U+${cp.toString(16)} selected W strokes must be distinct`);
	}
});

test("square-bottom W variants and derivatives build across weights and slopes", () => {
	for (const slope of ["upright", "italic"]) for (const weight of [120, 420, 920]) {
		for (const variant of ["square-bottom-serifless", "square-bottom-curly-serifless", "square-bottom-serifed", "square-bottom-curly-motion-serifed"]) {
			const para = parameters(variant, slope, weight);
			const store = buildGlyphs(para, filter).glyphStore;
			for (const cp of [0x57, 0x77, 0x1d21, 0x2c72, 0x2c73, 0x1df3f, 0x2ac, 0x28d, 0x51c, 0x51d, 0x20a9, 0xa7c2, 0xa7c3, 0x1df65]) {
				assert.ok(glyphPath(store.queryByUnicodeEnsured(cp)), `${slope} ${weight} ${variant} U+${cp.toString(16)}`);
			}
			if (variant.endsWith("serifless")) {
				const glyph = store.queryByUnicodeEnsured(0x1df3f);
				const inner = crossings(glyph, para.stroke + 2);
				assert.equal(inner.length, 6, `${slope} ${weight} ${variant} stacked counters=${inner}`);
				const base = verticalCrossings(glyph, (inner[1] + inner[2]) / 2);
				assert.ok(base.length >= 2 && Math.abs(base[1] - base[0] - para.stroke) < 0.1, `${slope} ${weight} ${variant} stacked base=${base}`);
			}
		}
	}
});

test("square bottoms join all strokes without hairline gaps", () => {
	for (const spacing of ["term", "quasi-proportional"]) for (const slope of ["upright", "italic"]) for (const weight of [120, 420, 920]) {
		for (const variant of ["square-bottom-serifless", "square-bottom-curly-serifless"]) {
			const para = parameters(variant, slope, weight, spacing);
			const store = buildGlyphs(para, mainFilter).glyphStore;
			for (const cp of [0x57, 0x77]) {
				const glyph = store.queryByUnicodeEnsured(cp);
				const baseline = crossings(glyph, 0.1 * para.stroke);
				assert.equal(baseline.length, 2, `${spacing} ${slope} ${weight} ${variant} U+${cp.toString(16)} baseline=${baseline}`);
				const inner = crossings(glyph, 1.8 * para.stroke);
				assert.equal(inner.length, 6, `${spacing} ${slope} ${weight} ${variant} U+${cp.toString(16)} inner=${inner}`);
				assert.ok(inner[2] - inner[1] > 0.03 * para.width && inner[4] - inner[3] > 0.03 * para.width, `${spacing} ${slope} ${weight} ${variant} U+${cp.toString(16)} gaps=${inner}`);
			}
		}
	}
});

test("square-bottom selections remain accessible as live W variants", () => {
	const para = parameters("square-bottom-serifless", "upright", 420, "term", true);
	const store = buildGlyphs(para, filter).glyphStore;
	for (const [cp, prime] of [[0x57, "capital-w"], [0x77, "w"], [0x2c72, "capital-w"], [0x2c73, "w"], [0xa7c2, "capital-w"], [0xa7c3, "w"]]) {
		const glyph = store.queryByUnicodeEnsured(cp);
		const tag = para.variants.primes.get(prime).tag;
		assert.ok(AnyCv.query(glyph).filter(gr => gr.tag === tag)
			.map(gr => store.queryByName(gr.get(glyph))).filter(Boolean)
			.some(alt => glyphPath(alt) !== glyphPath(glyph)), `U+${cp.toString(16)}`);
		if ([0x57, 0x77, 0x2c72, 0x2c73].includes(cp)) {
			const variants = para.variants.primes.get(prime).variants;
			const cvs = AnyCv.query(glyph);
			for (const body of ["square-bottom", "square-bottom-curly"]) for (const center of ["short-stem", "almost-flat-top", "flat-top"]) {
				const key = `${body}-${center}-serifless`;
				const cv = cvs.find(gr => gr.tag === tag && gr.rank === variants.get(key).rank);
				const alt = cv && store.queryByName(cv.get(glyph));
				assert.ok(alt && glyphPath(alt) !== glyphPath(glyph), `${key} U+${cp.toString(16)}`);
			}
		}
	}
});

test("all square-bottom serif options resolve for W and w", () => {
	for (const body of ["square-bottom", "square-bottom-curly"]) {
		for (const serif of ["serifless", "motion-serifed", "serifed", "top-right-motion-serifed", "bilateral-motion-serifed"]) {
			const key = `${body}-${serif}`;
			const store = buildGlyphs(parameters(key, "upright", 420), mainFilter).glyphStore;
			for (const cp of [0x57, 0x77, 0x2c72, 0x2c73]) {
				assert.ok(glyphPath(store.queryByUnicodeEnsured(cp)), `${key} U+${cp.toString(16)}`);
			}
		}
	}
});

test("square-bottom middle heights and base thickness remain distinct across weights", () => {
	for (const spacing of ["term", "quasi-proportional"]) for (const slope of ["upright", "italic"]) for (const weight of [120, 420, 920]) {
		for (const body of ["square-bottom", "square-bottom-curly"]) {
			const heights = new Map([[0x57, []], [0x77, []]]);
			for (const center of ["short-stem-", "", "almost-flat-top-", "flat-top-"]) {
				const key = `${body}-${center}serifless`;
				const para = parameters(key, slope, weight, spacing);
				const store = buildGlyphs(para, mainFilter).glyphStore;
				for (const cp of heights.keys()) {
					const glyph = store.queryByUnicodeEnsured(cp);
					const mid = verticalCrossings(glyph, glyph.advanceWidth / 2);
					const nearBase = crossings(glyph, para.stroke + Math.min(2, para.stroke * 0.1));
					assert.equal(nearBase.length, 6, `${spacing} ${slope} ${weight} ${key} U+${cp.toString(16)} near base=${nearBase}`);
					const base = verticalCrossings(glyph, (nearBase[1] + nearBase[2]) / 2);
					assert.ok(mid.length >= 2 && base.length >= 2, `${spacing} ${slope} ${weight} ${key} U+${cp.toString(16)}`);
					heights.get(cp).push(mid.at(-1));
					assert.ok(Math.abs(base[1] - base[0] - para.stroke) < 0.1, `${spacing} ${slope} ${weight} ${key} U+${cp.toString(16)} base=${base}`);
					if (center === "flat-top-" && spacing === "term") {
						const top = crossings(glyph, mid.at(-1) * 0.9);
						const minimum = Math.min(para.stroke, glyph.advanceWidth * 0.165);
						assert.equal(top.length, 6, `${spacing} ${slope} ${weight} ${key} U+${cp.toString(16)} top=${top}`);
						assert.ok(top[1] - top[0] >= minimum && top[5] - top[4] >= minimum, `${spacing} ${slope} ${weight} ${key} U+${cp.toString(16)} stems=${top}`);
					}
					assert.ok(nearBase[2] - nearBase[1] > 0.03 * para.width && nearBase[4] - nearBase[3] > 0.03 * para.width, `${spacing} ${slope} ${weight} ${key} U+${cp.toString(16)} near-base counters=${nearBase}`);
					const inner = crossings(glyph, Math.max(base[1] + para.stroke * 0.2, para.stroke * 1.8));
					assert.equal(inner.length, 6, `${spacing} ${slope} ${weight} ${key} U+${cp.toString(16)} inner=${inner}`);
					assert.ok(inner[2] - inner[1] > 0.03 * para.width && inner[4] - inner[3] > 0.03 * para.width, `${spacing} ${slope} ${weight} ${key} U+${cp.toString(16)} counters=${inner}`);
				}
			}
			for (const [cp, values] of heights) {
				assert.ok(values.every((v, i) => !i || v > values[i - 1] + 1), `${spacing} ${slope} ${weight} ${body} U+${cp.toString(16)} heights=${values}`);
				assert.ok(Math.abs(values[0] - values[3] / 2) < 0.1, `${spacing} ${slope} ${weight} ${body} U+${cp.toString(16)} heights=${values}`);
			}
		}
	}
});

test("quasi-proportional square-bottom stems match across serif combinations", () => {
	for (const slope of ["upright", "italic"]) for (const weight of [120, 420, 920]) {
		for (const body of ["square-bottom", "square-bottom-curly"]) {
			const refKey = `${body}-flat-top-serifless`;
			const ref = buildGlyphs(parameters(refKey, slope, weight, "quasi-proportional"), mainFilter).glyphStore;
			const tops = new Map();
			for (const cp of [0x57, 0x77, 0x2c72, 0x2c73]) {
				const glyph = ref.queryByUnicodeEnsured(cp);
				tops.set(cp, verticalCrossings(glyph, glyph.advanceWidth / 2).at(-1));
			}
			for (const center of ["short-stem-", "", "almost-flat-top-", "flat-top-"]) for (const serif of ["serifless", "motion-serifed", "serifed", "top-right-motion-serifed", "bilateral-motion-serifed"]) {
				const key = `${body}-${center}${serif}`;
				const para = parameters(key, slope, weight, "quasi-proportional");
				const store = buildGlyphs(para, mainFilter).glyphStore;
				for (const cp of [0x57, 0x77, 0x2c72, 0x2c73]) {
					const glyph = store.queryByUnicodeEnsured(cp);
					const height = verticalCrossings(glyph, glyph.advanceWidth / 2).at(-1);
					if (center === "short-stem-") assert.ok(Math.abs(height - tops.get(cp) / 2) < 0.1, `${slope} ${weight} ${key} U+${cp.toString(16)} height=${height}`);
					for (const [sample, y] of [["base", para.stroke + Math.min(2, para.stroke * 0.1)], ["middle", tops.get(cp) * 0.35]]) {
						const xs = crossings(glyph, y);
						assert.equal(xs.length, 6, `${slope} ${weight} ${key} U+${cp.toString(16)} y=${y} stems=${xs}`);
						const widths = [xs[1] - xs[0], xs[3] - xs[2], xs[5] - xs[4]];
						if (sample === "middle") {
							assert.ok(Math.max(widths[0], widths[2]) / Math.min(widths[0], widths[2]) < 1.1, `${slope} ${weight} ${key} U+${cp.toString(16)} y=${y} widths=${widths}`);
							assert.ok(widths[1] > 0.65 * widths[0] && widths[1] < 1.4 * widths[0], `${slope} ${weight} ${key} U+${cp.toString(16)} y=${y} widths=${widths}`);
						}
						assert.ok(xs[2] - xs[1] > 0.03 * para.width && xs[4] - xs[3] > 0.03 * para.width, `${slope} ${weight} ${key} U+${cp.toString(16)} y=${y} counters=${xs}`);
					}
				}
			}
		}
	}
});

test("square-bottom middle stems widen towards the notch", () => {
	for (const spacing of ["term", "quasi-proportional"]) for (const slope of ["upright", "italic"]) for (const weight of [120, 420, 920]) {
		for (const body of ["square-bottom", "square-bottom-curly"]) {
			const para = parameters(`${body}-flat-top-serifless`, slope, weight, spacing);
			const store = buildGlyphs(para, mainFilter).glyphStore;
			for (const [cp, height] of [[0x57, para.cap], [0x77, para.xHeight]]) {
				const glyph = store.queryByUnicodeEnsured(cp);
				const lower = crossings(glyph, height * 0.4);
				const upper = crossings(glyph, height * 0.8);
				assert.equal(lower.length, 6, `${spacing} ${slope} ${weight} ${body} U+${cp.toString(16)} lower=${lower}`);
				assert.equal(upper.length, 6, `${spacing} ${slope} ${weight} ${body} U+${cp.toString(16)} upper=${upper}`);
				assert.ok(upper[3] - upper[2] > 1.08 * (lower[3] - lower[2]), `${spacing} ${slope} ${weight} ${body} U+${cp.toString(16)} lower=${lower} upper=${upper}`);
			}
		}
	}
});

test("square-bottom middle and outer strokes remain balanced near the notch", () => {
	for (const spacing of ["term", "quasi-proportional"]) for (const slope of ["upright", "italic"]) for (const weight of [120, 420, 920]) {
		for (const body of ["square-bottom", "square-bottom-curly"]) for (const center of ["", "flat-top-"]) {
			const key = `${body}-${center}serifless`;
			const store = buildGlyphs(parameters(key, slope, weight, spacing), mainFilter).glyphStore;
			for (const cp of [0x57, 0x77]) {
				const glyph = store.queryByUnicodeEnsured(cp);
				const height = verticalCrossings(glyph, glyph.advanceWidth / 2).at(-1);
				const xs = crossings(glyph, height * 0.95);
				assert.equal(xs.length, 6, `${spacing} ${slope} ${weight} ${key} U+${cp.toString(16)}: ${xs}`);
				const widths = [xs[1] - xs[0], xs[3] - xs[2], xs[5] - xs[4]];
				const outer = (widths[0] + widths[2]) / 2;
				assert.ok(widths[1] >= 0.93 * outer && widths[1] <= (spacing === "term" ? 1.18 : 1.07) * outer, `${spacing} ${slope} ${weight} ${key} U+${cp.toString(16)}: ${widths}`);
			}
		}
	}
});

test("mono square-bottom W outer stems are lighter than the unchanged middle stem", () => {
	for (const slope of ["upright", "italic"]) for (const weight of [120, 420]) {
		for (const body of ["square-bottom", "square-bottom-curly"]) {
			const para = parameters(`${body}-flat-top-serifless`, slope, weight);
			const store = buildGlyphs(para, mainFilter).glyphStore;
			for (const [cp, height] of [[0x57, para.cap], [0x77, para.xHeight]]) {
				const xs = crossings(store.queryByUnicodeEnsured(cp), height * 0.95);
				const label = `${slope} ${weight} ${body} U+${cp.toString(16)}`;
				assert.equal(xs.length, 6, label);
				const middle = xs[3] - xs[2];
				const outer = (xs[1] - xs[0] + xs[5] - xs[4]) / 2;
				assert.ok(outer > 0.84 * middle && outer < 0.96 * middle, `${label}: outer=${outer}, middle=${middle}`);
			}
		}
	}
});

test("quasi-proportional square-bottom stems match default W weight", () => {
	for (const slope of ["upright", "italic"]) for (const weight of [120, 420, 920]) {
		const defaultPara = parameters("straight-serifless", slope, weight, "quasi-proportional");
		const defaultStore = buildGlyphs(defaultPara, mainFilter).glyphStore;
		for (const body of ["square-bottom", "square-bottom-curly"]) {
			const para = parameters(`${body}-flat-top-serifless`, slope, weight, "quasi-proportional");
			const store = buildGlyphs(para, mainFilter).glyphStore;
			for (const [cp, height] of [[0x57, para.cap], [0x77, para.xHeight]]) {
				const reference = crossings(defaultStore.queryByUnicodeEnsured(cp), height * 0.8);
				const actual = crossings(store.queryByUnicodeEnsured(cp), height * 0.8);
				assert.ok(reference.length >= 4 && actual.length >= 4, `${slope} ${weight} ${body} U+${cp.toString(16)}`);
				for (const [refWidth, width] of [
					[reference[1] - reference[0], actual[1] - actual[0]],
					[reference.at(-1) - reference.at(-2), actual.at(-1) - actual.at(-2)],
				]) {
					assert.ok(width >= 0.9 * refWidth && width <= 1.1 * refWidth, `${slope} ${weight} ${body} U+${cp.toString(16)} default=${refWidth} square=${width}`);
				}
			}
		}
	}
});

test("top serifs clear the tall middle stem in both spacings", () => {
	for (const spacing of ["term", "quasi-proportional"]) for (const slope of ["upright", "italic"]) for (const weight of [120, 420, 920]) {
		for (const body of ["square-bottom", "square-bottom-curly"]) for (const center of ["almost-flat-top", "flat-top"]) {
			for (const serif of ["serifless", "motion-serifed", "serifed", "top-right-motion-serifed", "bilateral-motion-serifed"]) {
				const key = `${body}-${center}-${serif}`;
				const para = parameters(key, slope, weight, spacing);
				const store = buildGlyphs(para, mainFilter).glyphStore;
				for (const cp of [0x57, 0x77]) {
					const glyph = store.queryByUnicodeEnsured(cp);
					const height = verticalCrossings(glyph, glyph.advanceWidth / 2).at(-1);
					const xs = crossings(glyph, height - Math.min(1, para.stroke * 0.05));
					assert.equal(xs.length, 6, `${spacing} ${slope} ${weight} ${key} U+${cp.toString(16)} top=${xs}`);
					assert.ok(xs[2] - xs[1] > 0.03 * para.width && xs[4] - xs[3] > 0.03 * para.width, `${spacing} ${slope} ${weight} ${key} U+${cp.toString(16)} top clearance=${xs}`);
				}
			}
		}
	}
});

test("tall square-bottom middle stems leave room beside the inner serifs", () => {
	for (const spacing of ["term", "quasi-proportional"]) for (const slope of ["upright", "italic"]) for (const weight of [120, 420, 920]) {
		for (const body of ["square-bottom", "square-bottom-curly"]) for (const center of ["almost-flat-top", "flat-top"]) {
			const prefix = `${body}-${center}`;
			const para = parameters(`${prefix}-serifless`, slope, weight, spacing);
			const ref = buildGlyphs(para, mainFilter).glyphStore;
			for (const serif of ["serifed", "top-right-motion-serifed", "bilateral-motion-serifed"]) {
				const key = `${prefix}-${serif}`;
				const store = buildGlyphs(parameters(key, slope, weight, spacing), mainFilter).glyphStore;
				for (const cp of [0x57, 0x77]) {
					const plain = ref.queryByUnicodeEnsured(cp);
					const glyph = store.queryByUnicodeEnsured(cp);
					const height = verticalCrossings(plain, plain.advanceWidth / 2).at(-1);
					const y = height - Math.min(para.stroke * 0.5, height * 0.1);
					const p = crossings(plain, y);
					const s = crossings(glyph, y);
					assert.equal(p.length, 6, `${spacing} ${slope} ${weight} ${key} U+${cp.toString(16)} plain=${p}`);
					assert.equal(s.length, 6, `${spacing} ${slope} ${weight} ${key} U+${cp.toString(16)} serifed=${s}`);
					const plainGap = p[4] - p[3];
					assert.ok(s[4] - s[3] >= 0.7 * plainGap, `${spacing} ${slope} ${weight} ${key} U+${cp.toString(16)} gaps=${p}, ${s}`);
					if (serif === "serifed")
						assert.ok(s[2] - s[1] >= 0.65 * (p[2] - p[1]), `${spacing} ${slope} ${weight} ${key} U+${cp.toString(16)} gaps=${p}, ${s}`);
				}
			}
		}
	}
});

test("short and default square-bottom serifs extend into the open top", () => {
	for (const spacing of ["term", "quasi-proportional"]) for (const slope of ["upright", "italic"]) for (const weight of [120, 420, 920]) {
		for (const body of ["square-bottom", "square-bottom-curly"]) for (const serif of ["serifed", "top-right-motion-serifed"]) {
			const refKey = `${body}-flat-top-${serif}`;
			const para = parameters(refKey, slope, weight, spacing);
			const ref = buildGlyphs(para, mainFilter).glyphStore;
			for (const center of ["", "short-stem-"]) {
				const key = `${body}-${center}${serif}`;
				const store = buildGlyphs(parameters(key, slope, weight, spacing), mainFilter).glyphStore;
				for (const [cp, top] of [[0x57, para.cap], [0x77, para.xHeight]]) {
					const glyph = store.queryByUnicodeEnsured(cp);
					const y = top - para.stroke * 0.5;
					const extended = crossings(glyph, y);
					const tall = crossings(ref.queryByUnicodeEnsured(cp), y);
					assert.equal(extended.length, 4, `${spacing} ${slope} ${weight} ${key} U+${cp.toString(16)}: ${extended}`);
					assert.equal(tall.length, 6, `${spacing} ${slope} ${weight} ${refKey} U+${cp.toString(16)}: ${tall}`);
					assert.ok(tall[4] - extended[2] > 0.018 * glyph.advanceWidth, `${spacing} ${slope} ${weight} ${key} U+${cp.toString(16)}: ${extended}, ${tall}`);
					assert.ok(extended[2] - extended[1] > 0.08 * glyph.advanceWidth, `${spacing} ${slope} ${weight} ${key} U+${cp.toString(16)}: ${extended}`);
					if (serif === "serifed")
						assert.ok(extended[1] - tall[1] > 0.018 * glyph.advanceWidth, `${spacing} ${slope} ${weight} ${key} U+${cp.toString(16)}: ${extended}, ${tall}`);
				}
			}
		}
	}
});

test("new middle-height selectors preserve existing ranks and resolve derivatives", () => {
	const baseline = parameters("square-bottom-serifless", "upright", 420, "term", true);
	for (const [prime, firstRank] of [["capital-w", 116], ["w", 135]]) {
		const variants = baseline.variants.primes.get(prime).variants;
		assert.equal(variants.get("square-bottom-serifless").rank, firstRank);
		assert.equal(variants.get("square-bottom-curly-serifless").rank, firstRank + 5);
		for (const body of ["square-bottom", "square-bottom-curly"]) {
			for (const center of ["short-stem", "almost-flat-top", "flat-top"]) {
				for (const serif of ["serifless", "motion-serifed", "serifed", "top-right-motion-serifed", "bilateral-motion-serifed"]) {
					assert.ok(variants.has(`${body}-${center}-${serif}`), `${prime} ${body}-${center}-${serif}`);
				}
			}
		}
	}
	for (const body of ["square-bottom", "square-bottom-curly"]) for (const center of ["short-stem", "almost-flat-top", "flat-top"]) {
		const key = `${body}-${center}-serifed`;
		const store = buildGlyphs(parameters(key, "italic", 920), filter).glyphStore;
		for (const cp of [0x57, 0x77, 0x1d21, 0x2c72, 0x2c73, 0x1df3f, 0x2ac, 0x28d, 0x51c, 0x51d, 0x20a9, 0xa7c2, 0xa7c3, 0x1df65])
			assert.ok(glyphPath(store.queryByUnicodeEnsured(cp)), `${key} U+${cp.toString(16)}`);
	}
	for (const body of ["square-bottom", "square-bottom-curly"]) {
		const key = `${body}-almost-flat-top-serifed`;
		const store = buildGlyphs(parameters(key, "upright", 420), mainFilter).glyphStore;
		for (const cp of [0x57, 0x77]) {
			const glyph = store.queryByUnicodeEnsured(cp);
			const sans = store.queryByName(MathSansSerif.get(glyph));
			assert.ok(sans && glyphPath(sans) !== glyphPath(glyph), `${key} U+${cp.toString(16)} math sans serif`);
			assert.equal(verticalCrossings(sans, sans.advanceWidth / 2).at(-1), verticalCrossings(glyph, glyph.advanceWidth / 2).at(-1), `${key} U+${cp.toString(16)} middle height`);
		}
	}
});

test("square-bottom outer terminals do not protrude above the top", () => {
	for (const slope of ["upright", "italic"]) for (const weight of [120, 420, 920]) {
		for (const body of ["square-bottom", "square-bottom-curly"]) for (const serif of ["serifless", "serifed"]) {
			const key = `${body}-flat-top-${serif}`;
			const store = buildGlyphs(parameters(key, slope, weight), mainFilter).glyphStore;
			for (const cp of [0x57, 0x77]) {
				const glyph = store.queryByUnicodeEnsured(cp);
				const top = verticalCrossings(glyph, glyph.advanceWidth / 2).at(-1);
				let maximum = -Infinity;
				for (const contour of new Geometry.SimplifyGeometry(glyph.geometry, glyph.gizmo, true).toBezArcs()) {
					for (const arc of contour) for (let k = 0; k <= 60; k++)
						maximum = Math.max(maximum, glyph.gizmo.unapply(arc.eval(k / 60)).y);
				}
				assert.ok(maximum <= top + 0.1, `${slope} ${weight} ${key} U+${cp.toString(16)} top=${top} maximum=${maximum}`);
			}
		}
	}
});
