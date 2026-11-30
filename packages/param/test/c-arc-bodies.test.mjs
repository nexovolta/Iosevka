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

test("small diamond C-derived symbols handle tangents at contour segment boundaries", async () => {
	await Geometry.Init();
	const make = await getParametersT({ paramsDir: fileURLToPath(new URL("../../../params", import.meta.url)) });
	const para = make({
		shape: { serifs: "sans", spacing: "quasi-proportional", weight: 303, width: 586, slope: "upright", slopeAngle: 0 },
		menu: { family: "C arc test", version: "34.9.0", width: 5, slope: "upright", weight: 200 },
		featureControl: { noCvSs: true, noLigation: true },
		metricOverride: {
			xHeight: 518,
			cap: 693,
			ascender: 732,
			descender: -186,
			sb: 80,
			contrast: "blend(weight, [260, 1.044], [530, 1.093], [930, 1.102])",
			archDepth: 192,
			smallArchDepth: 256,
		},
	});
	const names = new Set(["letterLike/capitulum.diamondArcFlatHook"]);
	const { glyphStore } = buildGlyphs(para, {
		blockIsNeeded: id => ["Symbol-Letter", "Letter-Latin-C", "Letter-Latin-Rams-Horn", "Letter-Greek-Lower-Rho-Symbol", "Mark-Above", "Mark-Below", "Mark-Overlay", "Mark-Horn-And-Angle"].includes(id),
		glyphIsNeeded: name => names.has(name),
	});
	for (const name of names) {
		const glyph = glyphStore.queryByNameEnsured(name);
		const contours = new Geometry.SimplifyGeometry(glyph.geometry, glyph.gizmo, true).toBezArcs();
		assert.ok(contours.length, `${name}: empty`);
		for (const contour of contours) for (let i = 0; i < contour.length; i++) {
			const a = contour[i].d;
			const b = contour[(i + 1) % contour.length].a;
			assert.ok([a.x, a.y, b.x, b.y].every(Number.isFinite), name);
			assert.ok(Math.hypot(a.x - b.x, a.y - b.y) < 0.02, `${name}: open contour`);
		}
	}
});

test("reversed diamond Cyrillic E retains its lower inner tangent in italic", async () => {
	await Geometry.Init();
	const make = await getParametersT({ paramsDir: fileURLToPath(new URL("../../../params", import.meta.url)) });
	const para = make({
		shape: { serifs: "sans", spacing: "term", weight: 530, width: 586, slope: "italic", slopeAngle: 10 },
		menu: { family: "C arc test", version: "34.9.0", width: 5, slope: "italic", weight: 400 },
		featureControl: { noCvSs: true, noLigation: true },
		metricOverride: {
			xHeight: 518,
			cap: 693,
			ascender: 732,
			descender: -186,
			sb: 72,
			contrast: 1.093,
			symbolMid: 305,
			accentWidth: 215,
			accentClearance: 68,
			accentHeight: 186,
			accentStackOffset: 234,
			leading: 1250,
			parenSize: 902,
			dotSize: 125,
			periodSize: 172,
			onumZeroHeightRatio: 1,
			essRatio: 1.12,
			archDepth: 192,
			smallArchDepth: 256,
			winMetricAscenderPad: 144,
			winMetricDescenderPad: 16,
		},
	});
	// Match the superscript miniature's sidebearing and stroke.
	para.sb = 54;
	para.stroke = 104.70593375724073;
	const name = "cyrl/e.diamondArcTopFlatHookBottomSerifed";
	const { glyphStore } = buildGlyphs(para, {
		blockIsNeeded: id => ["Letter-Latin-C", "Letter-Latin-Rams-Horn", "Letter-Greek-Lower-Rho-Symbol", "Mark-Above", "Mark-Below", "Mark-Overlay", "Mark-Horn-And-Angle"].includes(id),
		glyphIsNeeded: glyph => glyph === name,
	});
	const glyph = glyphStore.queryByNameEnsured(name);
	const contours = new Geometry.SimplifyGeometry(glyph.geometry, glyph.gizmo, true).toBezArcs();
	assert.ok(contours.length, `${name}: empty`);
	for (const contour of contours) for (let i = 0; i < contour.length; i++) {
		const a = contour[i].d;
		const b = contour[(i + 1) % contour.length].a;
		assert.ok([a.x, a.y, b.x, b.y].every(Number.isFinite), name);
		assert.ok(Math.hypot(a.x - b.x, a.y - b.y) < 0.02, `${name}: open contour`);
	}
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
		["capital-g", "G", "toothed-flat-hooked-hookless"],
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

test("lowercase lunate sigmas follow the C body while keeping rounded terminals", async () => {
	await Geometry.Init();
	const make = await getParametersT({ paramsDir: fileURLToPath(new URL("../../../params", import.meta.url)) });
	for (const weight of [120, 400, 900]) for (const width of [350, 500]) for (const slope of ["upright", "italic"]) {
		for (const [variant, expected] of [
			["top-flat-hooked-bottom-corner-hooked", "serifless"],
			["round-body-top-rounded-bottom-rounded", "roundedArcSerifless"],
			["diamond-body-top-rounded-bottom-rounded", "diamondArcSerifless"],
			["diamond-body-top-flat-hooked-bottom-corner-hooked", "diamondArcSerifless"],
		]) {
			const para = make({
				shape: { serifs: "sans", spacing: "normal", weight, width, slope, slopeAngle: slope === "italic" ? 9.4 : 0 },
				menu: { family: "C arc test", version: "34.9.0", width: 5, slope, weight },
				featureControl: { noCvSs: true, noLigation: true },
				variants: { design: { c: variant } },
			});
			const suffix = para.variantSelector.c;
			const names = new Set([
				"grek/sigmaLunate", "grek/revsigmaLunate", "grek/sigmaLunateDot", "grek/revsigmaLunateDot",
				`grek/sigmaLunate.${suffix}`, `grek/revsigmaLunate.${suffix}`,
				`c.${expected}`, `revc.${expected}`, "innerDotSmall",
			]);
			const { glyphStore } = buildGlyphs(para, {
				blockIsNeeded: id => ["Letter-Latin-C", "Letter-Latin-Rams-Horn", "Letter-Greek-Lower-Rho-Symbol", "Mark-Above", "Mark-Below", "Mark-Overlay", "Mark-Horn-And-Angle"].includes(id),
				glyphIsNeeded: name => names.has(name) || name.startsWith("innerDotSmall."),
			});
			const signature = name => {
				const g = glyphStore.queryByNameEnsured(name);
				return new Geometry.SimplifyGeometry(g.geometry, g.gizmo, true).toBezArcs()
					.map(contour => contour.map(arc => [arc.a, arc.b, arc.c, arc.d]));
			};
			for (const [code, name, reference] of [
				[0x3f2, "grek/sigmaLunate", `c.${expected}`],
				[0x37b, "grek/revsigmaLunate", `revc.${expected}`],
			]) {
				assert.equal(glyphStore.queryNameByUnicodeEnsured(code), name);
				assert.deepEqual(signature(name), signature(reference), `${weight} ${width} ${slope} ${variant}: ${name}`);
			}
			for (const [code, name] of [[0x37c, "grek/sigmaLunateDot"], [0x37d, "grek/revsigmaLunateDot"]]) {
				assert.equal(glyphStore.queryNameByUnicodeEnsured(code), name);
				assert.ok(signature(name).length, name);
			}
		}
	}
});

test("insular T round and diamond bodies connect to the topbar", async () => {
	await Geometry.Init();
	const make = await getParametersT({ paramsDir: fileURLToPath(new URL("../../../params", import.meta.url)) });
	for (const weight of [120, 400, 900]) for (const width of [350, 500]) for (const slope of ["upright", "italic"]) {
		for (const body of ["round", "diamond"]) {
			const variant = `${body}-body-top-rounded-bottom-rounded`;
			const para = make({
				shape: { serifs: "sans", spacing: "normal", weight, width, slope, slopeAngle: slope === "italic" ? 9.4 : 0 },
				menu: { family: "C arc test", version: "34.9.0", width: 5, slope, weight },
				featureControl: { noCvSs: true, noLigation: true },
				variants: { design: { "capital-c": variant, c: variant } },
			});
			const capSuffix = para.variantSelector.C;
			const lowerSuffix = para.variantSelector.c;
			const names = new Set([
				"TInsular", "tInsular", `TInsular.${capSuffix}`, `tInsular.${lowerSuffix}`,
				`TInsular.phonotypic.${capSuffix}.serifless`,
			]);
			const { glyphStore } = buildGlyphs(para, {
				blockIsNeeded: id => ["Letter-Latin-C", "Letter-Latin-Insular-T", "Letter-Latin-Upper-T", "Letter-Latin-Rams-Horn", "Letter-Greek-Lower-Rho-Symbol", "Mark-Above", "Mark-Below", "Mark-Overlay", "Mark-Horn-And-Angle"].includes(id),
				glyphIsNeeded: name => names.has(name),
			});
			for (const [code, name] of [[0xa786, "TInsular"], [0xa787, "tInsular"]]) {
				assert.equal(glyphStore.queryNameByUnicodeEnsured(code), name);
			}
			for (const name of ["TInsular", "tInsular", `TInsular.phonotypic.${capSuffix}.serifless`]) {
				const glyph = glyphStore.queryByNameEnsured(name);
				const contours = new Geometry.SimplifyGeometry(glyph.geometry, glyph.gizmo, true).toBezArcs();
				assert.equal(contours.length, 1, `${weight} ${width} ${slope} ${body} ${name}: disconnected`);
				for (const contour of contours) for (let i = 0; i < contour.length; i++) {
					const a = contour[i].d;
					const b = contour[(i + 1) % contour.length].a;
					assert.ok([a.x, a.y, b.x, b.y].every(Number.isFinite), name);
					assert.ok(Math.hypot(a.x - b.x, a.y - b.y) < 0.02, `${name}: open contour`);
				}
			}
		}
	}
});

test("round insular T retains the standard side-stroke weight", async () => {
	await Geometry.Init();
	const make = await getParametersT({ paramsDir: fileURLToPath(new URL("../../../params", import.meta.url)) });
	for (const weight of [120, 400, 900]) for (const width of [350, 500]) for (const slope of ["upright", "italic"]) {
		const para = make({
			shape: { serifs: "sans", spacing: "normal", weight, width, slope, slopeAngle: slope === "italic" ? 9.4 : 0 },
			menu: { family: "C arc test", version: "34.9.0", width: 5, slope, weight },
			featureControl: { noCvSs: true, noLigation: true },
		});
		const names = new Set(["TInsular.topRoundedBottomRounded", "TInsular.roundedArcTopRoundedBottomRounded",
			"tInsular.topRoundedBottomRounded", "tInsular.roundedArcTopRoundedBottomRounded"]);
		const { glyphStore } = buildGlyphs(para, {
			blockIsNeeded: id => ["Letter-Latin-C", "Letter-Latin-Insular-T", "Letter-Latin-Upper-T", "Letter-Latin-Rams-Horn", "Letter-Greek-Lower-Rho-Symbol", "Mark-Above", "Mark-Below", "Mark-Overlay", "Mark-Horn-And-Angle"].includes(id),
			glyphIsNeeded: name => names.has(name),
		});
		const strokeAt = (name, y) => {
			const glyph = glyphStore.queryByNameEnsured(name);
			const contours = new Geometry.SimplifyGeometry(glyph.geometry, glyph.gizmo, true).toBezArcs();
			const xs = [];
			for (const contour of contours) for (const arc of contour) {
				let a = glyph.gizmo.unapply(arc.eval(0));
				for (let i = 1; i <= 80; i++) {
					const b = glyph.gizmo.unapply(arc.eval(i / 80));
					if ((a.y <= y && b.y > y) || (b.y <= y && a.y > y))
						xs.push(a.x + (b.x - a.x) * (y - a.y) / (b.y - a.y));
					a = b;
				}
			}
			xs.sort((a, b) => a - b);
			assert.ok(xs.length >= 2, `${name}: missing side stroke`);
			return xs[1] - xs[0];
		};
		for (const [name, top] of [["TInsular", para.cap], ["tInsular", para.xHeight]]) {
			const standard = strokeAt(`${name}.topRoundedBottomRounded`, top / 2);
			const round = strokeAt(`${name}.roundedArcTopRoundedBottomRounded`, top / 2);
			assert.ok(round >= 0.9 * standard && round <= 1.1 * standard,
				`${weight} ${width} ${slope} ${name}: round stroke ${round}, standard ${standard}`);
		}
	}
});

test("Komi Sje follows the C body and retains its hook-serifs selector", async () => {
	await Geometry.Init();
	const make = await getParametersT({ paramsDir: fileURLToPath(new URL("../../../params", import.meta.url)) });
	const baseline = make({
		shape: { serifs: "sans", spacing: "normal", weight: 400, width: 500, slope: "upright" },
		menu: { family: "C arc test", version: "34.9.0", width: 5, slope: "upright", weight: 400 },
		featureControl: { noCvSs: true, noLigation: true },
	});
	for (const [prime, selector] of [["capital-c", "C"], ["c", "c"]]) {
		for (const [key, variant] of baseline.variants.primes.get(prime).variants) {
			const top = variant.selector[`${selector}/topSerif`];
			const body = variant.selector[selector];
			const prefix = body.startsWith("diamondArc") ? "diamondArc" : body.startsWith("roundedArc") ? "roundedArc" : "";
			const expected = prefix ? prefix + top[0].toUpperCase() + top.slice(1) : top;
			assert.equal(variant.selector[`${selector}/komiSje`], expected, `${prime}: ${key}`);
		}
	}
	for (const weight of [120, 400, 900]) for (const width of [350, 500]) for (const slope of ["upright", "italic"]) {
		for (const variant of [
			"top-flat-hooked-bottom-corner-hooked",
			"round-body-top-rounded-bottom-rounded",
			"diamond-body-top-rounded-bottom-rounded",
		]) for (const hook of ["serifless", "motion-serifed", "serifed"]) {
			const para = make({
				shape: { serifs: "sans", spacing: "normal", weight, width, slope, slopeAngle: slope === "italic" ? 9.4 : 0 },
				menu: { family: "C arc test", version: "34.9.0", width: 5, slope, weight },
				featureControl: { noCvSs: true, noLigation: true },
				variants: { design: { "capital-c": variant, c: variant, "komi-hook": hook } },
			});
			const hookSuffix = para.variantSelector["cyrl/komiHook"];
			const cases = [
				[0x50c, "cyrl/SjeKomi", "C"],
				[0x50d, "cyrl/sjeKomi", "c"],
			];
			const names = new Set();
			for (const [, name, selector] of cases) {
				names.add(name);
				names.add(`${name}.${para.variantSelector[`${selector}/komiSje`]}.${hookSuffix}`);
				if (variant === "top-flat-hooked-bottom-corner-hooked")
					names.add(`${name}.${para.variantSelector[`${selector}/topSerif`]}.${hookSuffix}`);
			}
			const { glyphStore } = buildGlyphs(para, {
				blockIsNeeded: id => ["Letter-Latin-C", "Letter-Latin-Upper-G", "Letter-Latin-Z", "Letter-Cyrillic-Ze", "Letter-Latin-Rams-Horn", "Letter-Greek-Lower-Rho-Symbol", "Mark-Above", "Mark-Below", "Mark-Overlay", "Mark-Horn-And-Angle"].includes(id),
				glyphIsNeeded: name => names.has(name) || name.startsWith("cyrl/SjeKomi.") || name.startsWith("cyrl/sjeKomi."),
			});
			const signature = name => {
				const glyph = glyphStore.queryByNameEnsured(name);
				return new Geometry.SimplifyGeometry(glyph.geometry, glyph.gizmo, true).toBezArcs()
					.map(contour => contour.map(arc => [arc.a, arc.b, arc.c, arc.d]));
			};
			for (const [code, name, selector] of cases) {
				assert.equal(glyphStore.queryNameByUnicodeEnsured(code), name);
				assert.deepEqual(signature(name), signature(`${name}.${para.variantSelector[`${selector}/komiSje`]}.${hookSuffix}`));
				if (variant === "top-flat-hooked-bottom-corner-hooked")
					assert.deepEqual(signature(name), signature(`${name}.${para.variantSelector[`${selector}/topSerif`]}.${hookSuffix}`));
			}
		}
	}
});

test("C body OpenType variants propagate to lunate sigma and Komi Sje", async () => {
	await Geometry.Init();
	const make = await getParametersT({ paramsDir: fileURLToPath(new URL("../../../params", import.meta.url)) });
	const para = make({
		shape: { serifs: "sans", spacing: "normal", weight: 400, width: 500, slope: "upright" },
		menu: { family: "C arc test", version: "34.9.0", width: 5, slope: "upright", weight: 400 },
		featureControl: { noCvSs: false, noLigation: true },
	});
	const { glyphStore } = buildGlyphs(para, {
		blockIsNeeded: id => ["Letter-Latin-C", "Letter-Latin-Upper-G", "Letter-Latin-Z", "Letter-Cyrillic-Ze", "Letter-Latin-Rams-Horn", "Letter-Greek-Lower-Rho-Symbol", "Mark-Above", "Mark-Below", "Mark-Overlay", "Mark-Horn-And-Angle"].includes(id),
		glyphIsNeeded: name => ["grek/sigmaLunate", "cyrl/sjeKomi"].some(base => name === base || name.startsWith(`${base}.`)),
	});
	const prime = para.variants.primes.get("c");
	const hookSuffix = para.variantSelector["cyrl/komiHook"];
	for (const key of ["round-body-top-rounded-bottom-rounded", "diamond-body-top-rounded-bottom-rounded"]) {
		const variant = prime.variants.get(key);
		assert.ok(variant, key);
		for (const [name, expected] of [
			["grek/sigmaLunate", `grek/sigmaLunate.${variant.selector.c}`],
			["cyrl/sjeKomi", `cyrl/sjeKomi.${variant.selector["c/komiSje"]}.${hookSuffix}`],
		]) {
			const glyph = glyphStore.queryByNameEnsured(name);
			const cv = AnyCv.query(glyph).find(v => v.tag === variant.tag && v.rank === variant.rank);
			assert.ok(cv, `${name}: ${key}`);
			assert.equal(cv.get(glyph), expected, `${name}: ${key}`);
		}
	}
});

test("diamond G and Komi Sje sides join their curves smoothly", async () => {
	await Geometry.Init();
	const make = await getParametersT({ paramsDir: fileURLToPath(new URL("../../../params", import.meta.url)) });
	const slopes = new Map();
	const cases = [
		["G.diamondArcToothedSeriflessHooked", false],
		["G.diamondArcToothlessRoundedSeriflessHooked", false],
		["smcpG.diamondArcToothedSeriflessHooked", true],
		["cyrl/SjeKomi.diamondArcSerifless.serifless", false],
		["cyrl/sjeKomi.diamondArcSerifless.serifless", true],
	];
	const names = new Set(cases.map(([name]) => name));
	for (const weight of [120, 400, 900]) for (const width of [350, 500]) for (const slope of ["upright", "italic"]) {
		const para = make({
			shape: { serifs: "sans", spacing: "normal", weight, width, slope, slopeAngle: slope === "italic" ? 9.4 : 0 },
			menu: { family: "C arc test", version: "34.9.0", width: 5, slope, weight },
			featureControl: { noCvSs: true, noLigation: true },
		});
		const { glyphStore } = buildGlyphs(para, {
			blockIsNeeded: id => ["Letter-Latin-C", "Letter-Latin-Upper-G", "Letter-Latin-Z", "Letter-Cyrillic-Ze", "Letter-Latin-Rams-Horn", "Letter-Greek-Lower-Rho-Symbol", "Mark-Above", "Mark-Below", "Mark-Overlay", "Mark-Horn-And-Angle"].includes(id),
			glyphIsNeeded: name => names.has(name),
		});
		for (const [name, small] of cases) {
			const top = small ? para.xHeight : para.cap;
			const glyph = glyphStore.queryByNameEnsured(name);
			const contours = new Geometry.SimplifyGeometry(glyph.geometry, glyph.gizmo, true).toBezArcs();
			const xs = contours.flatMap(contour => contour.map(arc => glyph.gizmo.unapply(arc.a).x));
			const xMin = Math.min(...xs);
			const xMax = Math.max(...xs);
			const joins = [0, 0];
			for (const contour of contours) {
				const arcs = contour.filter(arc => Math.hypot(arc.d.x - arc.a.x, arc.d.y - arc.a.y) > 0.1);
				for (let i = 0; i < arcs.length; i++) {
					const a = arcs[i];
					const b = arcs[(i + 1) % arcs.length];
					const p = glyph.gizmo.unapply(a.eval(1));
					const q = glyph.gizmo.unapply(b.eval(0));
					if (Math.hypot(p.x - q.x, p.y - q.y) > 0.1 ||
						p.x > xMin + (xMax - xMin) * 0.45 ||
						p.y < top * 0.08 || p.y > top * 0.92 || Math.abs(p.y - top * 0.5) < top * 0.08) continue;
					const prev = glyph.gizmo.unapply(a.eval(0.999));
					const next = glyph.gizmo.unapply(b.eval(0.001));
					const ax = p.x - prev.x;
					const ay = p.y - prev.y;
					const bx = next.x - q.x;
					const by = next.y - q.y;
					const angle = Math.atan2(Math.abs(ax * by - ay * bx), ax * bx + ay * by) * 180 / Math.PI;
					assert.ok(Number.isFinite(angle) && angle < 2, `${weight} ${width} ${slope} ${name}: ${angle} degree join`);
					joins[p.y < top * 0.5 ? 0 : 1]++;
				}
			}
			assert.ok(joins.every(count => count >= 2), `${name}: missing upper or lower arc joins`);
			const sideAt = y => {
				const xValues = [];
				for (const contour of contours) for (const arc of contour) {
					let a = glyph.gizmo.unapply(arc.eval(0));
					for (let i = 1; i <= 80; i++) {
						const b = glyph.gizmo.unapply(arc.eval(i / 80));
						if ((a.y <= y && b.y > y) || (b.y <= y && a.y > y))
							xValues.push(a.x + (b.x - a.x) * (y - a.y) / (b.y - a.y));
						a = b;
					}
				}
				assert.ok(xValues.length >= 2, `${name}: missing side at ${y}`);
				return Math.min(...xValues);
			};
			for (const start of [0.35, 0.55]) {
				const a = sideAt(top * start);
				const b = sideAt(top * (start + 0.05));
				const c = sideAt(top * (start + 0.1));
				assert.ok(Math.abs(b - (a + c) / 2) < 0.1, `${name}: curved diagonal`);
			}
			const middle = sideAt(top * 0.5 + 3);
			slopes.set(`${weight} ${width} ${slope} ${name}`, [
				Math.abs((top * 0.2 - 3) / (sideAt(top * 0.7) - middle)),
				Math.abs((top * 0.2 + 3) / (sideAt(top * 0.3) - middle)),
			]);
		}
	}
	for (const [key, narrow] of slopes) {
		if (!key.includes(" 350 ")) continue;
		const wide = slopes.get(key.replace(" 350 ", " 500 "));
		assert.ok(wide && narrow.every((value, i) => value > wide[i]), `${key}: narrower sides are not steeper`);
	}
});
