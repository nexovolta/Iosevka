import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import * as Toml from "@iarna/toml";
import { buildGlyphs } from "@iosevka/font-glyphs";
import * as Geometry from "@iosevka/geometry";
import { AnyCv } from "@iosevka/glyph/relation";
import * as TypoGeom from "typo-geom";

import { getParametersT } from "../../font/src/param/index.mjs";
import { parse } from "../src/variant.mjs";

const paramsDir = fileURLToPath(new URL("../../../params", import.meta.url));

test("Latin K straight-inverse variants retain their glyph selectors and ranks", () => {
	const data = Toml.parse(readFileSync(new URL("../../../params/variants.toml", import.meta.url), "utf8"));
	const primes = parse(data).primes;
	for (const [group, selector, rank] of [["capital-k", "K", 69], ["k", "k", 73]]) {
		const variants = primes.get(group).variants;
		const variant = variants.get("straight-inverse-serifless");
		assert.ok(variant, group);
		assert.equal(variant.selector[selector], "inverseConnectedSerifless");
		assert.equal(variant.rank, rank);
		assert.equal(variants.has("inverse-connected-serifless"), false);
	}
});

test("cursive K variants restore stem serifs without right-leg serifs", () => {
	const primes = parse(Toml.parse(readFileSync(new URL("../../../params/variants.toml", import.meta.url), "utf8"))).primes;
	const variants = primes.get("k").variants;
	assert.equal(variants.get("rounded-connected").selector.k, "cursiveConnectedSerifless");
	assert.equal(variants.get("rounded-connected").rank, 91);
	assert.equal(variants.get("cursive-top-left-serifed").rank, 110);
	assert.equal(variants.get("cursive-bottom-right-serifed").rank, 111);
	assert.equal(variants.get("cursive-top-left-and-bottom-right-serifed").rank, 112);
	assert.equal(variants.get("diagonal-tailed-cursive-serifless").rank, 115);
	assert.equal(variants.get("diagonal-tailed-cursive-top-left-serifed").rank, 116);
	for (const [name] of variants) {
		if (/^cursive-/.test(name)) assert.ok([
			"cursive-serifless", "cursive-top-left-serifed", "cursive-bottom-right-serifed",
			"cursive-top-left-and-bottom-right-serifed", "cursive-serifed", "cursive-full-serifed",
		].includes(name), name);
		if (/^diagonal-tailed-cursive-/.test(name)) assert.ok([
			"diagonal-tailed-cursive-serifless", "diagonal-tailed-cursive-top-left-serifed",
		].includes(name), name);
	}
	for (const [group, selector] of [["capital-k", "K"], ["k", "k"]]) {
		const options = primes.get(group).variants;
		for (const [name, suffix] of [
			["serifless", "Serifless"], ["top-left-serifed", "TopLeftSerifed"], ["serifed", "Serifed"],
		]) assert.equal(options.get(`rounded-connected-${name}`)?.selector[selector], `cursiveConnected${suffix}`);
		for (const name of options.keys()) if (name.startsWith("rounded-connected-"))
			assert.ok(["rounded-connected-serifless", "rounded-connected-top-left-serifed", "rounded-connected-serifed"].includes(name), name);
	}
});

test("capital K and Cyrillic ka expose independent rounded and inverse forms", async () => {
	const data = Toml.parse(readFileSync(new URL("../../../params/variants.toml", import.meta.url), "utf8"));
	const parsed = parse(data);
	const groups = [
		["capital-k", "K", "KHookRight"],
		["cyrl-capital-ka", "cyrl/Ka", "cyrl/KaDescender"],
		["cyrl-ka", "cyrl/ka", "cyrl/kaDescender"],
	];
	for (const [name, selector, derived] of groups) {
		const variants = parsed.primes.get(name).variants;
		for (const [body, suffix] of [
			["rounded-top", "roundedTop"],
			["rounded-bottom", "roundedBottom"],
			["rounded", "rounded"],
			["curly-inverse", "curlyInverse"],
		]) {
			for (const serif of ["serifless", "top-left-serifed", "serifed"]) {
				const variant = variants.get(`${body}-${serif}`);
				assert.ok(variant, `${name}: ${body}-${serif}`);
				assert.ok(variant.selector[selector].startsWith(suffix));
				assert.ok(variant.selector[derived].startsWith(suffix));
			}
		}
		const connected = variants.get("rounded-connected");
		assert.ok(connected);
		assert.equal(connected.selector[selector], "cursiveConnectedSerifless");
		assert.ok(variants.has("rounded-connected-serifed"));
	}
	for (const [body, suffix] of [["rounded-bottom", "roundedBottom"], ["curly-inverse", "curlyInverse"]]) {
		for (const serif of ["serifless", "top-left-serifed", "serifed"]) {
			const variant = parsed.primes.get("k").variants.get(`${body}-${serif}`);
			assert.ok(variant, `k: ${body}-${serif}`);
			assert.ok(variant.selector.k.startsWith(suffix));
		}
	}
	for (const [group, selector, body] of [
		["k", "k", "rounded-top"],
		["lower-kappa", "grek/kappa", "rounded-top"],
		["lower-kappa", "grek/kappa", "rounded-bottom"],
	]) for (const serif of ["serifless", "top-left-serifed", "top-right-inner-serifed", "serifed"]) {
		const variant = parsed.primes.get(group).variants.get(`${body}-${serif}`);
		assert.ok(variant, `${group} ${body}-${serif}`);
		assert.ok(variant.selector[selector].startsWith(body === "rounded-top" ? "roundedTop" : "roundedBottom"));
	}

	await Geometry.Init();
	const makePara = await getParametersT({ paramsDir });
	const para = makePara({
		shape: { serifs: "sans", spacing: "normal", weight: 400, width: 500, slope: "upright", slopeAngle: 0 },
		menu: { family: "K variant test", version: "34.9.0", width: 5, slope: "upright", weight: 400 },
		featureControl: { noCvSs: true, noLigation: true },
		variants: { design: {
			"capital-k": "curly-inverse-serifless",
			"cyrl-capital-ka": "rounded-bottom-serifless",
			"cyrl-ka": "rounded-connected",
		} },
	});
	assert.equal(para.variantSelector.K, "curlyInverseSerifless");
	assert.equal(para.variantSelector["cyrl/Ka"], "roundedBottomSerifless");
	assert.equal(para.variantSelector["cyrl/ka"], "cursiveConnectedSerifless");
	const { glyphStore } = buildGlyphs(para, {
		blockIsNeeded: id => id === "Letter-Latin-K",
		glyphIsNeeded: id => /^(?:K|KHookRight|KDescender|KVBar|KStroke|smcpK|smcpKDescender|smcpKVBar|k|kStroke|cyrl\/(?:Ka|KaDescender|KaVBar|KaStroke|ka|kaDescender|kaVBar|kaStroke))(?:\.|$)/.test(id),
	});
	for (const name of [
		"K", "KHookRight", "cyrl/Ka", "cyrl/KaDescender", "cyrl/KaVBar",
		"cyrl/KaStroke", "cyrl/ka", "cyrl/kaDescender", "cyrl/kaVBar",
		"cyrl/kaStroke", "cyrl/ka.BGR",
		"KHookRight.roundedTopSerifless", "KHookRight.roundedSerifless",
		"KHookRight.roundedBottomSerifless", "KHookRight.curlyInverseSerifless",
		"KHookRight.cursiveConnectedSerifless", "K.cursiveConnectedSerifless",
	]) {
		const glyph = glyphStore.queryByNameEnsured(name);
		assert.ok(glyph.geometry.toBezArcs().length, name);
	}
	assert.notDeepEqual(
		glyphStore.queryByNameEnsured("KHookRight.cursiveConnectedSerifless").geometry.toBezArcs(),
		glyphStore.queryByNameEnsured("K.cursiveConnectedSerifless").geometry.toBezArcs(),
	);
});

test("Cyrillic ka and Greek kappa connected selectors retain only stem serifs", () => {
	const primes = parse(Toml.parse(readFileSync(new URL("../../../params/variants.toml", import.meta.url), "utf8"))).primes;
	for (const [group, selector, hook] of [
		["cyrl-capital-ka", "cyrl/Ka", "cyrl/KaHook"],
		["cyrl-ka", "cyrl/ka", "cyrl/kaHook"],
		["lower-kappa", "grek/kappa", null],
	]) {
		const variants = primes.get(group).variants;
		for (const [name, suffix, rank] of [
			["serifless", "Serifless", group === "lower-kappa" ? 91 : 155],
			["top-left-serifed", "TopLeftSerifed", group === "lower-kappa" ? 92 : 156],
			["serifed", group === "lower-kappa" ? "SerifedKappa" : "Serifed", group === "lower-kappa" ? 98 : 157],
		]) {
			const variant = variants.get(`rounded-connected-${name}`);
			assert.ok(variant, `${group} ${name}`);
			assert.equal(variant.rank, rank);
			assert.equal(variant.selector[selector], `cursiveConnected${suffix}`);
			if (hook) assert.equal(variant.selector[hook], `cursiveConnectedKH${suffix}`);
		}
		for (const name of variants.keys()) if (name.startsWith("rounded-connected-"))
			assert.ok(["rounded-connected-serifless", "rounded-connected-top-left-serifed", "rounded-connected-serifed"].includes(name), `${group} ${name}`);
	}
});

test("connected hooked ka keeps a joined descender at every weight and slope", async () => {
	await Geometry.Init();
	const makePara = await getParametersT({ paramsDir });
	for (const slope of ["upright", "italic"]) for (const weight of [120, 400, 900]) {
		const para = makePara({
			shape: { serifs: "sans", spacing: "normal", weight, width: 500, slope, slopeAngle: slope === "italic" ? 9.4 : 0 },
			menu: { family: "Hooked ka test", version: "34.9.0", width: 5, slope, weight: 400 },
			featureControl: { noCvSs: true, noLigation: true },
		});
		const names = ["K", "smcpK"].flatMap(prefix =>
			["Serifless", "TopLeftSerifed", "Serifed", "TopRightSerifed", "BottomRightSerifed"]
				.map(ending => `${prefix}.cursiveConnectedKH${ending}`));
		const { glyphStore } = buildGlyphs(para, {
			blockIsNeeded: id => id === "Letter-Latin-K",
			glyphIsNeeded: id => names.includes(id),
		});
		for (const name of names) {
			const glyph = glyphStore.queryByNameEnsured(name);
			const contours = new Geometry.SimplifyGeometry(glyph.geometry, glyph.gizmo, true).toBezArcs();
			assert.equal(contours.length, 1, `${slope} ${weight} ${name}: disconnected outline`);
			const points = contours.flatMap(c => c.flatMap(a => [glyph.gizmo.unapply(a.a), glyph.gizmo.unapply(a.d)]));
			assert.ok(Math.min(...points.map(p => p.y)) < -20, `${slope} ${weight} ${name}: missing descender`);
			assert.ok(points.every(p => Number.isFinite(p.x) && Number.isFinite(p.y)), `${slope} ${weight} ${name}`);
		}
		for (const prefix of ["K", "smcpK"]) {
			const base = glyphStore.queryByNameEnsured(`${prefix}.cursiveConnectedKHSerifless`);
			for (const ending of ["TopRightSerifed", "BottomRightSerifed"]) {
				const name = `${prefix}.cursiveConnectedKH${ending}`;
				const glyph = glyphStore.queryByNameEnsured(name);
				const difference = new Geometry.BooleanGeometry(TypoGeom.Boolean.ClipType.Xor, [glyph.geometry, base.geometry]).toBezArcs();
				assert.equal(difference.length, 0, `${slope} ${weight} ${name}: unwanted leg serif`);
			}
		}
	}
});

test("rounded and inverse K joins remain connected at extreme weights", async () => {
	await Geometry.Init();
	const makePara = await getParametersT({ paramsDir });
	for (const slope of ["upright", "italic"]) for (const weight of [120, 900]) {
		const para = makePara({
			shape: { serifs: "sans", spacing: "normal", weight, width: 500, slope, slopeAngle: slope === "italic" ? 9.4 : 0 },
			menu: { family: "K join test", version: "34.9.0", width: 5, slope, weight: 400 },
			featureControl: { noCvSs: true, noLigation: true },
		});
		const names = [
			"KHookRight.roundedTopSerifless",
			"KHookRight.roundedBottomSerifed",
			"KHookRight.curlyInverseSerifed",
			"smcpK.roundedBottomBottomRightSerifed",
		];
		for (const [key, variant] of para.variants.primes.get("k").variants) {
			if (/^(rounded-bottom|curly-inverse)-/.test(key))
				names.push(`k.${variant.selector.k}`);
		}
		const { glyphStore } = buildGlyphs(para, {
			blockIsNeeded: id => id === "Letter-Latin-K",
			glyphIsNeeded: id => names.includes(id),
		});
		for (const name of names) {
			const glyph = glyphStore.queryByNameEnsured(name);
			const contours = new Geometry.SimplifyGeometry(glyph.geometry, glyph.gizmo, true).toBezArcs();
			assert.equal(contours.length, 1, `${slope} ${weight} ${name}`);
		}
	}
});

test("restored cursive K serifs stay on the stem across weights and slopes", async () => {
	await Geometry.Init();
	const makePara = await getParametersT({ paramsDir });
	for (const serifs of ["sans", "slab"]) for (const slope of ["upright", "italic"]) for (const weight of [120, 400, 900]) {
		const para = makePara({
			shape: { serifs, spacing: "normal", weight, width: 500, slope, slopeAngle: slope === "italic" ? 9.4 : 0 },
			menu: { family: "Cursive K serif test", version: "34.9.0", width: 5, slope, weight: 400 },
			featureControl: { noCvSs: true, noLigation: true },
		});
		const names = [
			...["K", "k"].flatMap(prefix => ["Serifless", "TopLeftSerifed", "Serifed", "TopRightSerifed", "BottomRightSerifed"]
				.map(ending => `${prefix}.cursiveConnected${ending}`)),
			...["cursive", "cursiveTailed"].flatMap(body => ["Serifless", "TopLeftSerifed"].map(ending => `k.${body}${ending}`)),
		];
		const { glyphStore } = buildGlyphs(para, {
			blockIsNeeded: id => id === "Letter-Latin-K",
			glyphIsNeeded: id => names.includes(id),
		});
		for (const [prefix, body, endings] of [
			["K", "cursiveConnected", ["TopLeftSerifed", "Serifed"]],
			["k", "cursiveConnected", ["TopLeftSerifed", "Serifed"]],
			["k", "cursive", ["TopLeftSerifed"]],
			["k", "cursiveTailed", ["TopLeftSerifed"]],
		]) {
			const base = glyphStore.queryByNameEnsured(`${prefix}.${body}Serifless`);
			const top = Math.max(...base.geometry.toBezArcs().flatMap(c =>
				c.flatMap(a => [base.gizmo.unapply(a.a).y, base.gizmo.unapply(a.d).y])));
			for (const ending of endings) {
				const name = `${prefix}.${body}${ending}`;
				const glyph = glyphStore.queryByNameEnsured(name);
				const added = new Geometry.BooleanGeometry(TypoGeom.Boolean.ClipType.Difference, [glyph.geometry, base.geometry]).toBezArcs();
				const points = added.flatMap(c => c.flatMap(a => Array.from({ length: 16 }, (_, i) => glyph.gizmo.unapply(a.eval(i / 16)))));
				assert.ok(points.length, `${serifs} ${slope} ${weight} ${name}: missing stem serif`);
				assert.ok(Math.max(...points.map(p => p.x)) < para.width * 0.6, `${serifs} ${slope} ${weight} ${name}: serif on right leg`);
				assert.ok(Math.max(...points.map(p => p.y)) > top - 1, `${serifs} ${slope} ${weight} ${name}: missing top serif`);
				if (ending === "Serifed")
					assert.ok(Math.min(...points.map(p => p.y)) < 1, `${serifs} ${slope} ${weight} ${name}: missing base serif`);
			}
		}
		for (const prefix of ["K", "k"]) {
			const base = glyphStore.queryByNameEnsured(`${prefix}.cursiveConnectedSerifless`);
			for (const ending of ["TopRightSerifed", "BottomRightSerifed"]) {
				const name = `${prefix}.cursiveConnected${ending}`;
				const glyph = glyphStore.queryByNameEnsured(name);
				const difference = new Geometry.BooleanGeometry(TypoGeom.Boolean.ClipType.Xor, [glyph.geometry, base.geometry]).toBezArcs();
				assert.equal(difference.length, 0, `${serifs} ${slope} ${weight} ${name}: unwanted leg serif`);
			}
		}
	}
});

test("restored K choices propagate to hooked and descender character variants", async () => {
	await Geometry.Init();
	const makePara = await getParametersT({ paramsDir });
	const para = makePara({
		shape: { serifs: "sans", spacing: "normal", weight: 400, width: 500, slope: "upright", slopeAngle: 0 },
		menu: { family: "Cursive K CV test", version: "34.9.0", width: 5, slope: "upright", weight: 400 },
		featureControl: { noCvSs: false, noLigation: true },
	});
	const { glyphStore } = buildGlyphs(para, {
		blockIsNeeded: id => id === "Letter-Latin-K" || id === "Mark-Overlay",
		glyphIsNeeded: () => true,
	});
	for (const [group, names, selectors] of [
		["capital-k", ["rounded-connected-top-left-serifed", "rounded-connected-serifed"], ["K", "KHookRight", "KDescender"]],
		["k", ["rounded-connected-top-left-serifed", "rounded-connected-serifed", "cursive-top-left-and-bottom-right-serifed", "diagonal-tailed-cursive-top-left-serifed"], ["k", "kHookTop", "kDescender"]],
	]) for (const name of names) {
		const variant = para.variants.primes.get(group).variants.get(name);
		assert.ok(variant, `${group} ${name}`);
		for (const selector of selectors) {
			const glyph = glyphStore.queryByNameEnsured(selector);
			const relation = AnyCv.query(glyph).find(cv => cv.tag === variant.tag && cv.rank === variant.rank);
			assert.ok(relation, `${selector} ${name}: missing CV relation`);
			assert.equal(relation.get(glyph), `${selector}.${variant.selector[selector]}`, `${selector} ${name}`);
		}
	}
	for (const [group, glyphs] of [
		["cyrl-capital-ka", ["cyrl/Ka", "cyrl/KaDescender", "cyrl/KaVBar", "cyrl/KaStroke", "cyrl/KaBashkir", "cyrl/KaHook", "cyrl/KaAleut"]],
		["cyrl-ka", ["cyrl/ka", "cyrl/ka.BGR", "cyrl/kaDescender", "cyrl/kaVBar", "cyrl/kaStroke", "cyrl/kaBashkir", "cyrl/kaHook", "cyrl/kaAleut"]],
		["lower-kappa", ["grek/kappa"]],
	]) for (const name of ["rounded-connected-serifless", "rounded-connected-top-left-serifed", "rounded-connected-serifed"]) {
		const variant = para.variants.primes.get(group).variants.get(name);
		for (const glyphName of glyphs) {
			const glyph = glyphStore.queryByNameEnsured(glyphName);
			const relation = AnyCv.query(glyph).find(cv => cv.tag === variant.tag && cv.rank === variant.rank);
			assert.ok(relation, `${glyphName} ${name}: missing CV relation`);
			assert.ok(glyphStore.queryByNameEnsured(relation.get(glyph)).geometry.toBezArcs().length, `${glyphName} ${name}`);
		}
	}
});

test("all K and Cyrillic ka serif variants have intact outlines", async () => {
	await Geometry.Init();
	const makePara = await getParametersT({ paramsDir });
	const groups = [
		["capital-k", "K", "K"],
		["capital-k", "KHookRight", "KHookRight"],
		["cyrl-capital-ka", "cyrl/Ka", "K"],
		["cyrl-ka", "cyrl/ka", "smcpK"],
		["cyrl-ka", "cyrl/ka", "k"],
		["k", "k", "k"],
	];
	for (const slope of ["upright", "italic"]) for (const weight of [120, 400, 900]) {
		const para = makePara({
			shape: { serifs: "sans", spacing: "normal", weight, width: 500, slope, slopeAngle: slope === "italic" ? 9.4 : 0 },
			menu: { family: "K serif test", version: "34.9.0", width: 5, slope, weight: 400 },
			featureControl: { noCvSs: true, noLigation: true },
		});
		const names = new Set();
		for (const [group, selector, glyph] of groups)
			for (const variant of para.variants.primes.get(group).variants.values())
				names.add(`${glyph}.${variant.selector[selector]}`);
		const { glyphStore } = buildGlyphs(para, {
			blockIsNeeded: id => id === "Letter-Latin-K",
			glyphIsNeeded: id => names.has(id),
		});
		for (const name of names) {
			const glyph = glyphStore.queryByNameEnsured(name);
			const contours = new Geometry.SimplifyGeometry(glyph.geometry, glyph.gizmo, true).toContours();
			const expected = /^k\.cursive(?:Tailed)?(?:Serifless|TopLeftSerifed|BottomRightSerifed|TopLeftAndBottomRightSerifed|Serifed|FullSerifed)$/.test(name) ? 2 : 1;
			assert.equal(contours.length, expected, `${slope} ${weight} ${name}`);
			assert.ok(contours.flat().every(point => Number.isFinite(point.x) && Number.isFinite(point.y)), `${slope} ${weight} ${name}`);
		}
	}
});
