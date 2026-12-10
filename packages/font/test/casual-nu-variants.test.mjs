import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { buildGlyphs } from "@iosevka/font-glyphs";
import * as Geometry from "@iosevka/geometry";
import { AnyCv } from "@iosevka/glyph/relation";
import { getParametersT } from "../src/param/index.mjs";
import { glyphPath } from "../src/glyph-svg.mjs";

await Geometry.Init();
const make = await getParametersT({ paramsDir: fileURLToPath(new URL("../../../params", import.meta.url)) });
const filter = {
	blockIsNeeded: id => [
		"Letter-Latin-V", "Letter-Latin-W", "Letter-Latin-Lower-Y", "Letter-Greek-Lower-Nu",
		"Letter-Latin-Lower-AE-OE", "Letter-Latin-Vend", "Mark-Overlay", "Mark-Horn-And-Angle", "Mark-Below", "Mark-Above",
	].includes(id),
	glyphIsNeeded: id => /^(?:v|w|y|YLoop|turnv|turnw|turny|grek\/lambda|latn\/lambda|cyrl\/U|grek\/nu|av|ay|ae\/a|shortSlash|dotBR|dotBelow|dotAbove)/.test(id),
};
function parameters(slope, weight, bend = "", enableCv = false, overrides = {}) {
	const tail = `casual-${bend}serifless`;
	return make({
		shape: { serifs: "sans", slope, slopeAngle: slope === "italic" ? 10 : 0, spacing: "term", weight, width: 500 },
		menu: { family: "Casual nu", version: "34.9.0", width: 5, slope, weight },
		variants: { design: { v: "casual-serifless", w: "casual-serifless", y: tail, "cyrl-capital-u": tail, "lower-lambda": tail, ...overrides } },
		featureControl: { noCvSs: !enableCv, noLigation: true },
	});
}
function contours(glyph) {
	return new Geometry.SimplifyGeometry(glyph.geometry, glyph.gizmo, true).toBezArcs();
}
function crossings(glyph, y) {
	const xs = [];
	for (const contour of contours(glyph)) for (const arc of contour) {
		let a = glyph.gizmo.unapply(arc.eval(0));
		for (let k = 1; k <= 120; k++) {
			const b = glyph.gizmo.unapply(arc.eval(k / 120));
			if ((a.y <= y && b.y > y) || (b.y <= y && a.y > y)) xs.push(a.x + (b.x - a.x) * (y - a.y) / (b.y - a.y));
			a = b;
		}
	}
	return xs.sort((a, b) => a - b);
}
function signedArea(glyph, contour) {
	const points = contour.flatMap(arc => Array.from({ length: 20 }, (_, i) => glyph.gizmo.unapply(arc.eval(i / 20))));
	return points.reduce((sum, p, i) => {
		const q = points[(i + 1) % points.length];
		return sum + p.x * q.y - q.x * p.y;
	}, 0) / 2;
}
function area(glyph, contour) {
	return Math.abs(signedArea(glyph, contour));
}
function hasDiagonalTerminal(glyph, bottom, stroke) {
	return contours(glyph).some(contour => contour.some(arc => {
		const [a, b, c, d] = [arc.a, arc.b, arc.c, arc.d].map(p => glyph.gizmo.unapply(p));
		const dx = d.x - a.x, dy = d.y - a.y;
		const cross = p => dx * (p.y - a.y) - dy * (p.x - a.x);
		return Math.min(Math.abs(a.y - bottom), Math.abs(d.y - bottom)) < 1
			&& dx * dy < 0 && Math.hypot(dx, dy) > stroke * 0.8
			&& Math.abs(cross(b)) < 0.1 && Math.abs(cross(c)) < 0.1;
	}));
}
function diagonalTerminalSlope(glyph, bottom, stroke) {
	for (const contour of contours(glyph)) for (const arc of contour) {
		const [a, b, c, d] = [arc.a, arc.b, arc.c, arc.d].map(p => glyph.gizmo.unapply(p));
		const dx = d.x - a.x, dy = d.y - a.y;
		const cross = p => dx * (p.y - a.y) - dy * (p.x - a.x);
		if (Math.min(Math.abs(a.y - bottom), Math.abs(d.y - bottom)) < 1
			&& dx * dy < 0 && Math.hypot(dx, dy) > stroke * 0.8
			&& Math.abs(cross(b)) < 0.1 && Math.abs(cross(c)) < 0.1) return Math.abs(dy / dx);
	}
	throw new Error("Missing diagonal terminal");
}

test("casual nu shapes join cleanly and retain their intended strokes", () => {
	for (const slope of ["upright", "italic"]) for (const weight of [120, 420, 920]) for (const bend of ["", "turn-"]) {
		const para = parameters(slope, weight, bend);
		const store = buildGlyphs(para, filter).glyphStore;
		const label = `${slope} ${weight} ${bend || "normal"}`;
		for (const cp of [0x76, 0x77, 0x79, 0x423, 0x3bb, 0xa739, 0xa73b, 0xa73d, 0xa761, 0xa769]) {
			const glyph = store.queryByUnicodeEnsured(cp);
			const paths = contours(glyph);
			assert.ok(glyphPath(glyph), `${label} U+${cp.toString(16)}`);
			assert.ok(paths.every(c => area(glyph, c) > para.stroke ** 2 * 0.05), `${label} U+${cp.toString(16)} has a hairline contour`);
			if (cp === 0xa73d) assert.equal(paths.length, 2, `${label} AY has a detached stroke or extra counter`);
			else if (![0xa739, 0xa73b].includes(cp)) assert.equal(paths.length, 1, `${label} U+${cp.toString(16)} has a gap or extra counter`);
		}
		const v = store.queryByUnicodeEnsured(0x76);
		const w = store.queryByUnicodeEnsured(0x77);
		const y = store.queryByUnicodeEnsured(0x79);
		const u = store.queryByUnicodeEnsured(0x423);
		const leftV = crossings(v, para.xHeight * 0.8);
		const leftY = crossings(y, para.xHeight * 0.8);
		assert.ok(leftV.slice(0, 2).every((x, i) => Math.abs(x - leftY[i]) < 0.1), `${label} y left stroke differs from v`);
		assert.equal(crossings(w, para.xHeight * 0.85).length, 6, `${label} w has an extra or missing upper stroke`);
		assert.ok(hasDiagonalTerminal(y, para.descender, para.stroke), `${label} y terminal`);
		assert.ok(hasDiagonalTerminal(u, 0, para.stroke), `${label} Cyrillic U terminal`);
		const right = Array.from({ length: 11 }, (_, i) => crossings(y, para.descender + (para.xHeight - para.descender) * (0.103 + i * 0.08)).at(-1));
		assert.ok(right.slice(2).every((_, i) => right[i] - 2 * right[i + 1] + right[i + 2] < 1), `${label} y right stroke has an inflection`);
		const lambda = store.queryByUnicodeEnsured(0x3bb);
		for (const yPos of [para.xHeight * 0.3, para.xHeight * 0.7]) {
			const yCross = crossings(y, yPos);
			const lambdaCross = crossings(lambda, para.xHeight - yPos);
			assert.equal(lambdaCross.length, yCross.length, `${label} lambda reflection`);
			const offset = lambdaCross.at(-1) - yCross.at(-1);
			assert.ok(yCross.every((x, i) => Math.abs(x + offset - lambdaCross[i]) < Math.max(0.3, 0.15 * para.stroke)), `${label} lambda reflection`);
		}
	}
});

test("casual W and WY have a straight, spike-free middle stroke", () => {
	for (const slope of ["upright", "italic"]) for (const weight of [120, 420, 920]) {
		const para = parameters(slope, weight);
		const store = buildGlyphs(para, filter).glyphStore;
		for (const cp of [0x77, 0xa761]) {
			const glyph = store.queryByUnicodeEnsured(cp);
			const samples = [0.75, 0.8, 0.85].map(y => crossings(glyph, para.xHeight * y));
			assert.ok(samples.every(xs => xs.length === 6), `${slope} ${weight} U+${cp.toString(16)} upper strokes`);
			for (const edge of [2, 3]) {
				assert.ok(Math.abs(samples[0][edge] - 2 * samples[1][edge] + samples[2][edge]) < 0.2, `${slope} ${weight} U+${cp.toString(16)} middle edge`);
			}
			const top = contours(glyph).flatMap(c => c.flatMap(a => [a.a, a.b, a.c, a.d].map(p => glyph.gizmo.unapply(p))))
				.filter(p => p.x > glyph.advanceWidth * 0.45 && p.x < glyph.advanceWidth * 0.7);
			assert.ok(top.every(p => p.y <= para.xHeight + 0.1), `${slope} ${weight} U+${cp.toString(16)} middle spike`);
		}
	}
});

test("the casual AV bar joins the strokes without crossing the v", () => {
	for (const slope of ["upright", "italic"]) for (const weight of [120, 420, 520, 640, 720, 920]) {
		const para = parameters(slope, weight);
		const store = buildGlyphs(para, filter).glyphStore;
		const glyph = store.queryByUnicodeEnsured(0xa73b);
		const right = store.queryByName("avBar/vRight");
		const barY = para.xHeight * 0.52;
		const bar = crossings(glyph, barY);
		const rightEdge = crossings(right, barY).at(-1);
		const paths = contours(glyph);
		const label = `${slope} ${weight}`;
		assert.equal(bar.length, 2, `${label} bar is disconnected`);
		assert.ok(bar.at(-1) <= rightEdge + 0.1, `${label} bar crosses the v`);
		assert.equal(paths.filter(c => signedArea(glyph, c) < 0).length, 1, `${label} detached stroke`);
		assert.ok(paths.every(c => area(glyph, c) > para.stroke ** 2 * 0.05), `${label} hairline counter`);
	}
});

test("nu-style left serifs stay connected without top spikes or closed W counters", () => {
	for (const slope of ["upright", "italic"]) for (const weight of [120, 420, 920]) {
		for (const serif of ["motion-serifed", "top-left-serifed", "serifed"]) {
			for (const bend of ["", "turn-"]) {
				const v = `casual-${serif}`, y = `casual-${bend}${serif}`;
				const para = parameters(slope, weight, bend, false, { v, w: v, y, "lower-nu": "casual-serifed" });
				const store = buildGlyphs(para, filter).glyphStore;
				for (const cp of [0x76, 0x77, 0x79, 0xa761]) {
					const glyph = store.queryByUnicodeEnsured(cp);
					const paths = contours(glyph);
					const label = `${slope} ${weight} ${y} U+${cp.toString(16)}`;
					assert.equal(paths.length, 1, `${label} gap or closed counter`);
					const maxY = Math.max(...paths.flatMap(c => c.flatMap(a => Array.from({ length: 30 }, (_, i) => glyph.gizmo.unapply(a.eval(i / 29)).y))));
					assert.ok(maxY <= para.xHeight + 0.1, `${label} top spike`);
				}
				if (serif === "motion-serifed") {
					assert.equal(glyphPath(store.queryByUnicodeEnsured(0x76)), glyphPath(store.queryByUnicodeEnsured(0x3bd)), `${slope} ${weight} serifed nu`);
				}
			}
		}
	}
});

test("casual y right-motion serifs match v without closing the counter", () => {
	for (const slope of ["upright", "italic"]) for (const weight of [120, 200, 300, 420, 520, 640, 720, 820, 920]) {
		for (const bend of ["", "turn-"]) for (const serif of ["top-right-motion-serifed", "bilateral-motion-serifed"]) {
			const para = parameters(slope, weight, bend, false, {
				v: `casual-${serif}`, y: `casual-${bend}${serif}`,
			});
			const store = buildGlyphs(para, filter).glyphStore;
			const v = store.queryByUnicodeEnsured(0x76);
			const y = store.queryByUnicodeEnsured(0x79);
			const vCross = crossings(v, para.xHeight - 0.1 * para.stroke);
			const yCross = crossings(y, para.xHeight - 0.1 * para.stroke);
			const label = `${slope} ${weight} ${bend}${serif}`;
			assert.equal(contours(y).length, 1, `${label} gap or closed counter`);
			assert.ok(contours(y).every(c => area(y, c) > para.stroke ** 2 * 0.05), `${label} hairline contour`);
			assert.equal(yCross.length, vCross.length, `${label} top strokes`);
			assert.ok(Math.abs(yCross.at(-2) - vCross.at(-2)) < 0.1, `${label} right serif length`);
			assert.ok(Math.abs(yCross.at(-1) - vCross.at(-1)) < 0.1, `${label} right serif alignment`);
		}
	}
});

test("the turn tail bends further left while retaining its diagonal terminal", () => {
	for (const slope of ["upright", "italic"]) for (const weight of [120, 420, 920]) {
		const normalPara = parameters(slope, weight);
		const normal = buildGlyphs(normalPara, filter).glyphStore;
		const turn = buildGlyphs(parameters(slope, weight, "turn-"), filter).glyphStore;
		for (const [cp, bottom] of [[0x79, normalPara.descender], [0x423, 0]]) {
			const straightSlope = diagonalTerminalSlope(normal.queryByUnicodeEnsured(cp), bottom, normalPara.stroke);
			const bentSlope = diagonalTerminalSlope(turn.queryByUnicodeEnsured(cp), bottom, normalPara.stroke);
			assert.ok(bentSlope > straightSlope + 0.15, `${slope} ${weight} U+${cp.toString(16)} terminal angle`);
		}
	}
});

test("casual y terminals stay close to the v left stem", () => {
	for (const slope of ["upright", "italic"]) {
		const para = parameters(slope, 120);
		const normal = buildGlyphs(para, filter).glyphStore;
		const turn = buildGlyphs(parameters(slope, 120, "turn-"), filter).glyphStore;
		const v = crossings(normal.queryByUnicodeEnsured(0x76), para.xHeight * 0.8);
		const width = v.at(-1) - v[0];
		for (const [store, minimum] of [[normal, 0.08], [turn, -0.03]]) {
			const terminal = crossings(store.queryByUnicodeEnsured(0x79), para.descender + 5);
			assert.equal(terminal.length, 2, `${slope} tail terminal`);
			assert.ok((terminal[0] + terminal[1]) / 2 >= v[0] + minimum * width, `${slope} tail reaches too far left`);
		}
	}
});

test("casual choices are available as live character variants", () => {
	const para = parameters("upright", 420, "", true);
	const store = buildGlyphs(para, filter).glyphStore;
	for (const [cp, prime, firstRank, bends] of [[0x76, "v", 18, false], [0x77, "w", 175, false], [0x79, "y", 81, true], [0x423, "cyrl-capital-u", 81, true], [0x3bb, "lower-lambda", 101, true]]) {
		const glyph = store.queryByUnicodeEnsured(cp);
		const def = para.variants.primes.get(prime);
		for (const [index, bend] of (bends ? ["", "turn-"] : [""]).entries()) {
			for (const [serifIndex, serif] of ["serifless", "motion-serifed", "serifed", "top-right-motion-serifed", "bilateral-motion-serifed"].entries()) {
				const key = `casual-${bend}${serif}`;
				const rank = firstRank + index * 5 + serifIndex;
				assert.equal(def.variants.get(key).rank, rank, `${prime} ${key}`);
				const cv = AnyCv.query(glyph).find(gr => gr.tag === def.tag && gr.rank === rank);
				const alt = cv && store.queryByName(cv.get(glyph));
				assert.ok(alt && glyphPath(alt), `${prime} ${key} live CV`);
				if (rank !== firstRank) assert.notEqual(glyphPath(alt), glyphPath(glyph), `${prime} ${key} shape`);
			}
			const key = `casual-${bend}top-left-serifed`;
			const rank = ({ v: 23, w: 180, y: 91, "cyrl-capital-u": 91, "lower-lambda": 111 })[prime] + index;
			assert.equal(def.variants.get(key).rank, rank, `${prime} ${key}`);
			const cv = AnyCv.query(glyph).find(gr => gr.tag === def.tag && gr.rank === rank);
			const alt = cv && store.queryByName(cv.get(glyph));
			assert.ok(alt && glyphPath(alt) !== glyphPath(glyph), `${prime} ${key} live CV`);
		}
	}
});

test("turned and hooked derivatives build in both casual tail forms", () => {
	for (const slope of ["upright", "italic"]) for (const weight of [120, 420, 920]) for (const bend of ["", "turn-"]) {
		const para = parameters(slope, weight, bend);
		const store = buildGlyphs(para, filter).glyphStore;
		for (const cp of [0x28c, 0x28d, 0x28e, 0x1b4, 0x2c71, 0x2c73, 0x2c74, 0x1efe, 0x1eff]) {
			const glyph = store.queryByUnicodeEnsured(cp);
			const paths = contours(glyph);
			const label = `${slope} ${weight} ${bend} U+${cp.toString(16)}`;
			assert.ok(glyphPath(glyph), label);
			assert.ok(paths.every(c => area(glyph, c) > para.stroke ** 2 * 0.05), `${label} has a hairline contour`);
			if (![0x2c74, 0x1efe, 0x1eff].includes(cp)) assert.equal(paths.length, 1, `${label} has a gap or extra counter`);
		}
	}
});

test("curly hooked derivatives follow the casual choices and retain their serifs", () => {
	for (const [selector, cp] of [["v", 0x2c71], ["w", 0x2c73], ["y", 0x1b4]]) {
		const glyph = variant => buildGlyphs(parameters("upright", 420, "", false, { [selector]: variant }), filter).glyphStore.queryByUnicodeEnsured(cp);
		const casual = glyph("casual-serifless");
		assert.equal(glyphPath(casual), glyphPath(glyph("curly-serifless")), `${selector} curly hook`);
		assert.notEqual(glyphPath(casual), glyphPath(glyph("straight-serifless")), `${selector} straight hook`);
		assert.notEqual(glyphPath(casual), glyphPath(glyph("casual-motion-serifed")), `${selector} motion serif`);
		assert.notEqual(glyphPath(casual), glyphPath(glyph("casual-serifed")), `${selector} full serif`);
	}
});

test("casual v hooks and Y loops preserve their counters and clean joins", () => {
	for (const slope of ["upright", "italic"]) for (const weight of [120, 420, 720, 920]) {
		for (const serif of ["serifless", "motion-serifed", "serifed", "top-right-motion-serifed", "bilateral-motion-serifed"]) {
			const para = parameters(slope, weight, "", false, {
				v: `casual-${serif}`, y: `casual-${serif}`, "capital-y": `curly-${serif}`,
			});
			const store = buildGlyphs(para, filter).glyphStore;
			for (const [cp, expectedHoles] of [[0x2c71, 0], [0x2c74, 1], [0x1efe, 1], [0x1eff, 1]]) {
				const glyph = store.queryByUnicodeEnsured(cp);
				const paths = contours(glyph);
				const label = `${slope} ${weight} ${serif} U+${cp.toString(16)}`;
				assert.equal(paths.filter(c => signedArea(glyph, c) < 0).length, 1, `${label} detached stroke`);
				assert.equal(paths.filter(c => signedArea(glyph, c) > 0).length, expectedHoles, `${label} counter`);
				assert.ok(paths.every(c => area(glyph, c) > para.stroke ** 2 * 0.05), `${label} hairline`);
				if (cp === 0x2c71 || cp === 0x2c74) {
					const bottom = paths.flatMap(c => c.flatMap(a => [a.a, a.b, a.c, a.d].map(p => glyph.gizmo.unapply(p).y)));
					assert.ok(Math.min(...bottom) >= -0.1, `${label} baseline protrusion`);
				}
			}
		}
	}
});

test("curly looped Y and y use the casual left stroke and its motion serif", () => {
	for (const slope of ["upright", "italic"]) for (const weight of [120, 420, 920]) {
		for (const serif of ["serifless", "motion-serifed"]) {
			const para = parameters(slope, weight, "", false, { y: `casual-${serif}`, "capital-y": `curly-${serif}` });
			const store = buildGlyphs(para, filter).glyphStore;
			const capSuffix = serif === "serifless" ? "Serifless" : "MotionSerifed";
			for (const [y, loop, top] of [
				[store.queryByUnicodeEnsured(0x79), store.queryByUnicodeEnsured(0x1eff), para.xHeight],
				[store.queryByName(`yCap.casual${capSuffix}`), store.queryByUnicodeEnsured(0x1efe), para.cap],
			]) {
				const height = top * 0.95;
				const delta = Math.abs(crossings(y, height)[0] - crossings(loop, height)[0]);
				assert.ok(delta < para.stroke * 0.35 + top * 0.01, `${slope} ${weight} ${serif} ${top}: ${delta}`);
			}
		}
	}
});

test("full-serif y-hook and WY do not develop detached or hairline contours", () => {
	for (const slope of ["upright", "italic"]) for (const weight of [120, 200, 420, 640, 920]) {
		const para = parameters(slope, weight, "", false, { y: "casual-serifed" });
		const store = buildGlyphs(para, filter).glyphStore;
		for (const cp of [0x1b4, 0xa761]) {
			const glyph = store.queryByUnicodeEnsured(cp);
			const paths = contours(glyph);
			const label = `${slope} ${weight} U+${cp.toString(16)}`;
			assert.equal(paths.filter(c => signedArea(glyph, c) < 0).length, 1, `${label} detached stroke`);
			assert.ok(paths.every(c => area(glyph, c) > para.stroke ** 2 * 0.05), `${label} hairline contour`);
		}
	}
});

test("casual W, AY and WY retain open gaps with right-motion serif selections", () => {
	for (const slope of ["upright", "italic"]) for (const weight of [420, 640, 920]) {
		for (const bend of ["", "turn-"]) for (const serif of ["top-right-motion-serifed", "bilateral-motion-serifed"]) {
			const para = parameters(slope, weight, "", false, { w: `casual-${serif}`, y: `casual-${bend}${serif}` });
			const store = buildGlyphs(para, filter).glyphStore;
			for (const [cp, expected] of [[0x77, 0], [0xa73d, 1], [0xa761, 0]]) {
				const glyph = store.queryByUnicodeEnsured(cp);
				const holes = contours(glyph).filter(c => signedArea(glyph, c) > 0);
				assert.equal(holes.length, expected, `${slope} ${weight} ${bend}${serif} U+${cp.toString(16)}`);
			}
		}
	}
});

test("heavy italic casual lambda keeps its counter open with right-motion serifs", () => {
	for (const weight of [820, 920]) for (const bend of ["", "turn-"]) {
		for (const serif of ["top-right-motion-serifed", "bilateral-motion-serifed"]) {
			const para = parameters("italic", weight, "", false, { "lower-lambda": `casual-${bend}${serif}` });
			const glyph = buildGlyphs(para, filter).glyphStore.queryByUnicodeEnsured(0x3bb);
			assert.equal(contours(glyph).length, 1, `${weight} ${bend}${serif}`);
		}
	}
});

test("standalone casual derivatives have motion and full serifs", () => {
	for (const [selector, cps] of [
		["v", [0x76, 0x28c, 0x2c71, 0x2c74, 0xa769]],
		["w", [0x77, 0x28d, 0x2c73]],
		["y", [0x79, 0x28e, 0x1b4, 0x1eff]],
		["cyrl-capital-u", [0x423]], ["lower-lambda", [0x3bb]],
	]) {
		const stores = ["serifless", "motion-serifed", "serifed"].map(serif =>
			buildGlyphs(parameters("upright", 420, "", false, { [selector]: `casual-${serif}` }), filter).glyphStore);
		for (const cp of cps) {
			const paths = stores.map(store => glyphPath(store.queryByUnicodeEnsured(cp)));
			assert.notEqual(paths[0], paths[1], `${selector} U+${cp.toString(16)} motion serif`);
			assert.notEqual(paths[0], paths[2], `${selector} U+${cp.toString(16)} full serif`);
		}
	}
});

test("casual vend keeps serifs on its vertical stem", () => {
	function vend(variant) {
		return buildGlyphs(parameters("upright", 420, "", false, { v: variant }), filter).glyphStore.queryByUnicodeEnsured(0xa769);
	}
	const plain = vend("casual-serifless");
	const right = vend("casual-top-right-motion-serifed");
	const left = vend("casual-motion-serifed");
	const bilateral = vend("casual-bilateral-motion-serifed");
	const full = vend("casual-serifed");
	assert.equal(glyphPath(right), glyphPath(plain));
	assert.equal(glyphPath(bilateral), glyphPath(left));
	assert.notEqual(glyphPath(left), glyphPath(plain));
	const y = -215 + 5;
	const plainBase = crossings(plain, y), fullBase = crossings(full, y);
	assert.ok(fullBase.at(-1) - fullBase[0] > plainBase.at(-1) - plainBase[0], "full serif adds a base to the stem");
});

test("Cyrillic U can select its casual shape independently of y", () => {
	const a = buildGlyphs(parameters("upright", 420, "", false, { "cyrl-capital-u": "straight-serifless" }), filter).glyphStore;
	const b = buildGlyphs(parameters("upright", 420, "", false, { y: "straight-serifless" }), filter).glyphStore;
	const c = buildGlyphs(parameters("upright", 420), filter).glyphStore;
	assert.equal(glyphPath(a.queryByUnicodeEnsured(0x79)), glyphPath(c.queryByUnicodeEnsured(0x79)));
	assert.notEqual(glyphPath(a.queryByUnicodeEnsured(0x423)), glyphPath(c.queryByUnicodeEnsured(0x423)));
	assert.equal(glyphPath(b.queryByUnicodeEnsured(0x423)), glyphPath(c.queryByUnicodeEnsured(0x423)));
	assert.notEqual(glyphPath(b.queryByUnicodeEnsured(0x79)), glyphPath(c.queryByUnicodeEnsured(0x79)));
});

test("casual ligatures follow the corresponding Latin selector", () => {
	const casual = buildGlyphs(parameters("upright", 420), filter).glyphStore;
	for (const [selector, cps] of [["v", [0xa739, 0xa73b, 0xa769]], ["y", [0xa73d, 0xa761]]]) {
		const straight = buildGlyphs(parameters("upright", 420, "", false, { [selector]: "straight-serifless" }), filter).glyphStore;
		for (const cp of cps) {
			assert.notEqual(glyphPath(casual.queryByUnicodeEnsured(cp)), glyphPath(straight.queryByUnicodeEnsured(cp)), `${selector} U+${cp.toString(16)}`);
		}
	}
});
