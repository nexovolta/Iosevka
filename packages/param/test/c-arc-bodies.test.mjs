import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { buildGlyphs } from "@iosevka/font-glyphs";
import * as Geometry from "@iosevka/geometry";
import { AnyCv } from "@iosevka/glyph/relation";

import { getParametersT } from "../../font/src/param/index.mjs";
import { buildCVSS } from "../../font-otl/lib/gsub-cv-ss.mjs";

test("OpenType registers every overflow feature for a variant family", () => {
	const features = [];
	const gsub = {
		beginBlock: () => ({}),
		endBlock: () => {},
		createFeature: tag => ({ tag }),
		addCommonFeature: feature => (features.push(feature.tag), feature),
	};
	const glyphStore = {
		namedEntries: () => [],
		namedEntriesWithFilter: () => [],
	};
	const variants = {
		primes: new Map([["test", { tag: "cv01", overflowTags: ["cv02", "cv03"] }]]),
		composites: new Map(),
	};
	const cvs = buildCVSS(gsub, { variants }, glyphStore);
	assert.deepEqual(features, ["cv01", "cv02", "cv03"]);
	assert.deepEqual([...cvs.keys()], features);
});

test("C-family body variants resolve their terminal combinations", async () => {
	await Geometry.Init();
	const make = await getParametersT({ paramsDir: fileURLToPath(new URL("../../../params", import.meta.url)) });
	const para = make({
		shape: { serifs: "sans", spacing: "normal", weight: 400, width: 500, slope: "upright" },
		menu: { family: "C arc test", version: "34.9.0", width: 5, slope: "upright", weight: 400 },
		featureControl: { noCvSs: true, noLigation: true },
	});

	const cases = [
		["capital-c", "C", "top-flat-hooked-bottom-corner-hooked"],
		["c", "c", "top-flat-hooked-bottom-corner-hooked"],
		["cyrl-capital-e", "cyrl/E", "top-flat-hooked-bottom-corner-hooked"],
		["cyrl-e", "cyrl/e", "top-flat-hooked-bottom-corner-hooked"],
		["cyrl-capital-koppa", "cyrl/Koppa", "flat-hooked-serifless"],
		["cyrl-koppa", "cyrl/koppa", "flat-hooked-serifless"],
	];
	const names = new Set();
	for (const [primeName, selector, suffix] of cases) for (const body of ["round-body", "diamond-body"]) {
		const key = `${body}-${suffix}`;
		const variant = para.variants.primes.get(primeName).variants.get(key);
		assert.ok(variant, `${primeName}.${key}`);
		assert.ok(variant.tag && variant.rank > 0 && variant.rank <= 255, `${primeName}.${key}`);
		assert.equal(para.variants.selectorTree.get(variant.tag, variant.rank)[1], variant);
		if (primeName === "capital-c" || primeName === "c") {
			const standard = para.variants.primes.get(primeName).variants.get(suffix);
			for (const terminal of ["topSerif", "bottomSerif"]) {
				const dependent = `${selector}/${terminal}`;
				assert.equal(variant.selector[dependent], standard.selector[dependent], `${key}: ${dependent}`);
			}
			const tresillo = primeName === "c" ? "tresillo" : "Tresillo";
			names.add(`${tresillo}.${standard.selector[selector]}`);
			names.add(`${tresillo}.${variant.selector[selector]}`);
			if (primeName === "c") {
				names.add(`oeOpen/oOpen.${variant.selector.oOpen}`);
				names.add(`letterLike/centreLineSymbol.${variant.selector.c}`);
				names.add(`letterLike/capitulum.${variant.selector.c}`);
			} else {
				names.add(`currency/euroCurrencySign.${variant.selector.C}`);
			}
		}
		names.add(`${selector}.${variant.selector[selector]}`);
		if (primeName === "c") names.add(`cCurlyTail.${variant.selector.cCurlyTail}`);
		if (primeName === "cyrl-capital-e") names.add(`cyrl/EIotated.${variant.selector["cyrl/YeUkrainian"]}`);
		if (primeName === "cyrl-e") names.add(`cyrl/eIotated.${variant.selector["cyrl/yeUkrainian"]}`);
	}
	const { glyphStore } = buildGlyphs(para, {
		blockIsNeeded: id => ["Letter-Latin-C", "Letter-Latin-Upper-G", "Letter-Latin-Z", "Letter-Latin-Lower-AE-OE", "Letter-Cyrillic-Ze", "Letter-Cyrillic-Iotated", "Digits-Three", "Letter-Latin-Rams-Horn", "Letter-Greek-Lower-Rho-Symbol", "Symbol-Currency", "Symbol-Letter", "Mark-Above", "Mark-Below", "Mark-Overlay", "Mark-Horn-And-Angle"].includes(id),
		glyphIsNeeded: name => names.has(name),
	});
	for (const name of names) {
		const glyph = glyphStore.queryByNameEnsured(name);
		const contours = new Geometry.SimplifyGeometry(glyph.geometry, glyph.gizmo, true).toBezArcs();
		assert.ok(contours.length, `${name}: empty`);
		assert.ok(contours.every(contour => contour.every(arc =>
			[arc.a, arc.b, arc.c, arc.d].every(p => Number.isFinite(p.x) && Number.isFinite(p.y)))), name);
	}
});

test("diamond C bodies join their terminals across weights and widths", async () => {
	await Geometry.Init();
	const make = await getParametersT({ paramsDir: fileURLToPath(new URL("../../../params", import.meta.url)) });
	const slopes = new Map();
	for (const weight of [120, 400, 900]) for (const width of [500, 350]) for (const slope of ["upright", "italic"]) {
		const para = make({
			shape: { serifs: "sans", spacing: "normal", weight, width, slope, slopeAngle: slope === "italic" ? 9.4 : 0 },
			menu: { family: "C arc test", version: "34.9.0", width: 5, slope, weight },
			featureControl: { noCvSs: true, noLigation: true },
		});
		const cases = [];
		for (const [prime, selector, targets, top] of [
			["capital-c", "C", ["C", "revC"], para.cap],
			["c", "c", ["c", "revc"], para.xHeight],
		]) for (const terminal of [
			"top-rounded-bottom-rounded",
			"top-serifed-bottom-serifed",
			"top-flat-hooked-bottom-corner-hooked",
			"top-diagonal-cut-bottom-vertical-cut",
		]) {
			const variant = para.variants.primes.get(prime).variants.get(`diamond-body-${terminal}`);
			assert.ok(variant, `${prime}: ${terminal}`);
			for (const target of targets) cases.push({ name: `${target}.${variant.selector[selector]}`, target, terminal, top });
		}
		const names = new Set(cases.map(item => item.name));
		const { glyphStore } = buildGlyphs(para, {
			blockIsNeeded: id => ["Letter-Latin-C", "Letter-Latin-Rams-Horn", "Letter-Greek-Lower-Rho-Symbol", "Mark-Above", "Mark-Below", "Mark-Overlay", "Mark-Horn-And-Angle"].includes(id),
			glyphIsNeeded: name => names.has(name),
		});
		for (const { name, target, terminal, top } of cases) {
			const glyph = glyphStore.queryByNameEnsured(name);
			const contours = new Geometry.SimplifyGeometry(glyph.geometry, glyph.gizmo, true).toBezArcs();
			assert.equal(contours.length, 1, `${weight} ${width} ${slope} ${name}: disconnected`);
			for (const contour of contours) for (let i = 0; i < contour.length; i++) {
				const a = contour[i].d;
				const b = contour[(i + 1) % contour.length].a;
				assert.ok([a.x, a.y, b.x, b.y].every(Number.isFinite), name);
				assert.ok(Math.hypot(a.x - b.x, a.y - b.y) < 0.02, `${name}: open contour`);
			}
			if (terminal !== "top-rounded-bottom-rounded") continue;
			const xValues = contours.flatMap(contour =>
				contour.map(arc => glyph.gizmo.unapply(arc.a).x));
			const xMin = Math.min(...xValues);
			const xMax = Math.max(...xValues);
			const reverse = target.startsWith("rev");
			const joinCounts = [0, 0];
			for (const contour of contours) {
				const arcs = contour.filter(arc => Math.hypot(arc.d.x - arc.a.x, arc.d.y - arc.a.y) > 0.1);
				for (let i = 0; i < arcs.length; i++) {
					const a = arcs[i];
					const b = arcs[(i + 1) % arcs.length];
					const p = glyph.gizmo.unapply(a.eval(1));
					const q = glyph.gizmo.unapply(b.eval(0));
					if (Math.hypot(p.x - q.x, p.y - q.y) > 0.1 ||
						(reverse ? p.x < xMax - (xMax - xMin) * 0.6 : p.x > xMin + (xMax - xMin) * 0.6) ||
						p.y < top * 0.08 || p.y > top * 0.92 || Math.abs(p.y - top * 0.5) < top * 0.08) continue;
					const prev = glyph.gizmo.unapply(a.eval(0.999));
					const next = glyph.gizmo.unapply(b.eval(0.001));
					const ax = p.x - prev.x;
					const ay = p.y - prev.y;
					const bx = next.x - q.x;
					const by = next.y - q.y;
					const angle = Math.atan2(Math.abs(ax * by - ay * bx), ax * bx + ay * by) * 180 / Math.PI;
					assert.ok(Number.isFinite(angle) && angle < 2, `${weight} ${width} ${slope} ${name}: ${angle} degree join`);
					joinCounts[p.y < top * 0.5 ? 0 : 1]++;
				}
			}
			assert.ok(joinCounts.every(count => count >= 2), `${name}: missing upper or lower arc joins`);
			const sideAt = y => {
				const xs = [];
				for (const contour of contours) for (const arc of contour) {
					let a = glyph.gizmo.unapply(arc.eval(0));
					for (let i = 1; i <= 80; i++) {
						const b = glyph.gizmo.unapply(arc.eval(i / 80));
						if ((a.y <= y && b.y > y) || (b.y <= y && a.y > y)) {
							xs.push(a.x + (b.x - a.x) * (y - a.y) / (b.y - a.y));
						}
						a = b;
					}
				}
				assert.ok(xs.length >= 2, `${weight} ${width} ${slope} ${name}: ${xs.length} intersections at ${y}`);
				return target.startsWith("rev") ? Math.max(...xs) : Math.min(...xs);
			};
			const middle = sideAt(top * 0.5 + 3);
			const upper = sideAt(top * 0.7);
			const lower = sideAt(top * 0.3);
			for (const start of [0.35, 0.55]) {
				const a = sideAt(top * start);
				const b = sideAt(top * (start + 0.05));
				const c = sideAt(top * (start + 0.1));
				assert.ok(Math.abs(b - (a + c) / 2) < 0.1, `${weight} ${width} ${slope} ${name}: curved diagonal`);
			}
			slopes.set(`${weight} ${width} ${slope} ${target}`, [
				Math.abs((top * 0.2 - 3) / (upper - middle)),
				Math.abs((top * 0.2 + 3) / (lower - middle)),
			]);
		}
	}
	for (const [key, narrow] of slopes) {
		if (!key.includes(" 350 ")) continue;
		const wide = slopes.get(key.replace(" 350 ", " 500 "));
		assert.ok(wide && narrow.every((value, i) => value > wide[i]), `${key}: narrower sides are not steeper`);
	}
});

test("diamond Koppa bodies retain their descenders in heavy narrow italic", async () => {
	await Geometry.Init();
	const make = await getParametersT({ paramsDir: fileURLToPath(new URL("../../../params", import.meta.url)) });
	const para = make({
		shape: { serifs: "sans", spacing: "normal", weight: 900, width: 350, slope: "italic", slopeAngle: 9.4 },
		menu: { family: "C arc test", version: "34.9.0", width: 5, slope: "italic", weight: 900 },
		featureControl: { noCvSs: true, noLigation: true },
	});
	const names = new Set();
	for (const [prime, target] of [["cyrl-capital-koppa", "cyrl/Koppa"], ["cyrl-koppa", "cyrl/koppa"]]) {
		for (const [key, variant] of para.variants.primes.get(prime).variants) {
			if (key.startsWith("diamond-body-")) names.add(`${target}.${variant.selector[target]}`);
		}
	}
	assert.ok(names.size);
	const { glyphStore } = buildGlyphs(para, {
		blockIsNeeded: id => ["Letter-Latin-C", "Letter-Latin-Rams-Horn", "Letter-Greek-Lower-Rho-Symbol", "Mark-Above", "Mark-Below", "Mark-Overlay", "Mark-Horn-And-Angle"].includes(id),
		glyphIsNeeded: name => names.has(name),
	});
	for (const name of names) {
		const glyph = glyphStore.queryByNameEnsured(name);
		const contours = new Geometry.SimplifyGeometry(glyph.geometry, glyph.gizmo, true).toBezArcs();
		const points = contours.flatMap(contour => contour.flatMap(arc =>
			Array.from({ length: 20 }, (_, i) => glyph.gizmo.unapply(arc.eval(i / 20)))));
		assert.ok(points.length && points.every(p => Number.isFinite(p.x) && Number.isFinite(p.y)), name);
		assert.ok(Math.min(...points.map(p => p.y)) < -20, `${name}: missing descender`);
	}
});

test("Cyrillic E exposes new overflow alternates to OpenType", async () => {
	await Geometry.Init();
	const make = await getParametersT({ paramsDir: fileURLToPath(new URL("../../../params", import.meta.url)) });
	const para = make({
		shape: { serifs: "sans", spacing: "normal", weight: 400, width: 500, slope: "upright" },
		menu: { family: "C arc test", version: "34.9.0", width: 5, slope: "upright", weight: 400 },
		featureControl: { noCvSs: false, noLigation: true },
	});
	const { glyphStore } = buildGlyphs(para, {
		blockIsNeeded: id => ["Letter-Latin-C", "Letter-Latin-Rams-Horn", "Letter-Greek-Lower-Rho-Symbol", "Mark-Above", "Mark-Below", "Mark-Overlay", "Mark-Horn-And-Angle"].includes(id),
		glyphIsNeeded: name => name === "cyrl/E" || name.startsWith("cyrl/E."),
	});
	const prime = para.variants.primes.get("cyrl-capital-e");
	const glyph = glyphStore.queryByNameEnsured("cyrl/E");
	for (const tag of prime.overflowTags) {
		const variant = [...prime.variants.values()].find(v => v.tag === tag);
		assert.ok(variant, tag);
		const cv = AnyCv.query(glyph).find(v => v.tag === tag && v.rank === variant.rank);
		assert.ok(cv, tag);
		assert.equal(cv.get(glyph), `cyrl/E.${variant.selector["cyrl/E"]}`);
	}
});
