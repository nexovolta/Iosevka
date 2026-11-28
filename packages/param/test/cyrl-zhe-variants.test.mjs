import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import * as Toml from "@iarna/toml";
import { buildGlyphs } from "@iosevka/font-glyphs";
import * as Geometry from "@iosevka/geometry";
import * as TypoGeom from "typo-geom";

import { getParametersT } from "../../font/src/param/index.mjs";
import { parse } from "../src/variant.mjs";

const paramsDir = fileURLToPath(new URL("../../../params", import.meta.url));
const bodies = [
	["straight", "straight"], ["straight-inverse", "straightInverse"],
	["curly", "curly"], ["curly-inverse", "curlyInverse"],
	["symmetric-touching", "symmetricTouching"], ["symmetric-connected", "symmetricConnected"],
	["cursive-connected", "cursiveConnected"], ["rounded-top", "roundedTop"],
	["rounded-bottom", "roundedBottom"], ["rounded", "rounded"],
];
const placements = [
	["top-left-serifed", "TopLeftSerifed"], ["top-right-serifed", "TopRightSerifed"],
	["bottom-left-serifed", "BottomLeftSerifed"], ["bottom-right-serifed", "BottomRightSerifed"],
];
const corners = [
	["top-left", "topLeft"], ["top-right", "topRight"],
	["bottom-left", "bottomLeft"], ["bottom-right", "bottomRight"],
];
function serifVariant(mask) {
	if (!mask) return ["serifless", "Serifless"];
	if (mask === 15) return ["full-serifed", "FullSerifed"];
	const selected = corners.filter((_, i) => mask & (1 << i));
	return [
		`${selected.map(corner => corner[0]).join("-and-")}-serifed`,
		`${selected.map(corner => corner[1][0].toUpperCase() + corner[1].slice(1)).join("And")}Serifed`,
	];
}
function allowedSerifs(group, body) {
	if (body === "rounded") return 0;
	if (body === "rounded-top") return 12;
	if (body === "rounded-bottom") return 3;
	if (group === "cyrl-zhe" && body === "cursive-connected") return 0;
	if (group === "cyrl-zhe" && body === "cursive") return 12;
	return 15;
}

test("Zhe selectors expose K leg shapes and lowercase-only cursive loops", () => {
	const primes = parse(Toml.parse(readFileSync(new URL("../../../params/variants.toml", import.meta.url), "utf8"))).primes;
	for (const [group, selector] of [["cyrl-capital-zhe", "cyrl/Zhe"], ["cyrl-zhe", "cyrl/zhe"]]) {
		const variants = primes.get(group).variants;
		for (const [name, suffix] of bodies) assert.equal(variants.get(name)?.selector[selector], suffix, `${group} ${name}`);
		assert.equal(variants.has("inverse-connected"), false);
		assert.equal(variants.has("rounded-connected"), false);
	}
	assert.equal(primes.get("cyrl-capital-zhe").variants.has("cursive"), false);
	assert.equal(primes.get("cyrl-zhe").variants.get("cursive").selector["cyrl/zhe"], "cursive");
});

test("Zhe serif placements preserve existing selector ranks and cover each body", () => {
	const primes = parse(Toml.parse(readFileSync(new URL("../../../params/variants.toml", import.meta.url), "utf8"))).primes;
	for (const [group, selector, groupBodies] of [
		["cyrl-capital-zhe", "cyrl/Zhe", bodies],
		["cyrl-zhe", "cyrl/zhe", [...bodies, ["cursive", "cursive"]]],
	]) {
		const variants = primes.get(group).variants;
		for (const [name, suffix] of groupBodies) {
			assert.ok(variants.get(name).rank <= groupBodies.length, `${group} ${name} rank changed`);
			for (let mask = 0; mask < 16; mask++) {
				const [placement, ending] = serifVariant(mask);
				const variant = variants.get(`${name}-${placement}`);
				if (mask & ~allowedSerifs(group, name)) assert.equal(variant, undefined, `${group} ${name}-${placement}`);
				else assert.equal(variant?.selector[selector], suffix + ending);
			}
			assert.equal(variants.has(`${name}-top-serifed`), false);
			assert.equal(variants.has(`${name}-base-serifed`), false);
		}
	}
});

test("Zhe serif placements and derived forms build without detached contours", async () => {
	await Geometry.Init();
	const makePara = await getParametersT({ paramsDir });
	for (const serifs of ["sans", "slab"]) for (const slope of ["upright", "italic"]) for (const weight of [120, 400, 900]) {
		const para = makePara({
			shape: { serifs, spacing: "normal", weight, width: 500, slope, slopeAngle: slope === "italic" ? 9.4 : 0 },
			menu: { family: "Zhe serif test", version: "34.9.0", width: 5, slope, weight: 400 },
			featureControl: { noCvSs: true, noLigation: true },
		});
		const names = new Set();
		for (const [body, suffix] of [...bodies, ["cursive", "cursive"]]) for (let mask = 0; mask < 16; mask++) {
			const [, ending] = serifVariant(mask);
			if (!(mask & ~allowedSerifs("cyrl-zhe", body)))
				for (const prefix of ["cyrl/zhe", "cyrl/zheDescender", "cyrl/zhe.BGR", "cyrl/dzzhe.upright/right", "cyrl/dzzhe.italic/right", "cyrl/zhwe/right"])
					names.add(`${prefix}.${suffix}${ending}`);
			if (suffix !== "cursive" && !(mask & ~allowedSerifs("cyrl-capital-zhe", body))) for (const prefix of ["cyrl/Zhe", "cyrl/ZheDescender", "cyrl/Dzzhe/right", "cyrl/Zhwe/right"])
				names.add(`${prefix}.${suffix}${ending}`);
		}
		const { glyphStore } = buildGlyphs(para, {
			blockIsNeeded: id => id === "Letter-Cyrillic-Zhe" || id === "Letter-Cyrillic-Dzzhe-Zhwe",
			glyphIsNeeded: id => names.has(id),
		});
		for (const name of names) {
			const glyph = glyphStore.queryByNameEnsured(name);
			const contours = new Geometry.SimplifyGeometry(glyph.geometry, glyph.gizmo, true).toContours();
			assert.ok(contours.length, `${serifs} ${slope} ${weight} ${name}: empty`);
			assert.ok(contours.flat().every(point => Number.isFinite(point.x) && Number.isFinite(point.y)), `${serifs} ${slope} ${weight} ${name}: nonfinite`);
			if (/^cyrl\/(?:Zhe|zhe)(?:Descender)?\.(?!BGR\.)/.test(name))
				assert.equal(contours.length, /^cyrl\/zhe(?:Descender)?\.cursive(?!Connected)/.test(name) ? 3 : 1, `${serifs} ${slope} ${weight} ${name}: detached contour or unexpected hole`);
		}
	}
});

test("Zhe individual outer serifs add ink only at the selected corner", async () => {
	await Geometry.Init();
	const makePara = await getParametersT({ paramsDir });
	for (const slope of ["upright", "italic"]) for (const weight of [120, 400, 900]) {
		const para = makePara({
			shape: { serifs: "sans", spacing: "normal", weight, width: 500, slope, slopeAngle: slope === "italic" ? 9.4 : 0 },
			menu: { family: "Zhe serif location", version: "34.9.0", width: 5, slope, weight: 400 },
			featureControl: { noCvSs: true, noLigation: true },
		});
		const names = ["cyrl/Zhe", "cyrl/zhe"].flatMap(prefix =>
			["straight", "roundedTop", "roundedBottom", ...(prefix === "cyrl/zhe" ? ["cursive"] : [])].flatMap(body =>
				["Serifless", ...placements.map(([, ending]) => ending)].map(ending => `${prefix}.${body}${ending}`)));
		const { glyphStore } = buildGlyphs(para, {
			blockIsNeeded: id => id === "Letter-Cyrillic-Zhe",
			glyphIsNeeded: id => names.includes(id),
		});
		for (const prefix of ["cyrl/Zhe", "cyrl/zhe"]) for (const body of ["straight", "roundedTop", "roundedBottom", ...(prefix === "cyrl/zhe" ? ["cursive"] : [])]) {
			for (const [index, [, ending]] of placements.entries()) {
				if (body === "cursive" && index < 2) continue;
				if (body === "roundedTop" && index < 2) continue;
				if (body === "roundedBottom" && index >= 2) continue;
				const glyph = glyphStore.queryByNameEnsured(`${prefix}.${body}${ending}`);
				const other = glyphStore.queryByNameEnsured(`${prefix}.${body}Serifless`);
				const difference = new Geometry.BooleanGeometry(TypoGeom.Boolean.ClipType.Difference, [glyph.geometry, other.geometry]).toBezArcs();
				const components = difference.flatMap(c => {
					const samples = c.flatMap(a => Array.from({ length: 16 }, (_, i) => glyph.gizmo.unapply(a.eval(i / 16))));
					let area = 0, cx = 0, cy = 0;
					for (const [i, p] of samples.entries()) {
						const next = samples[(i + 1) % samples.length];
						const cross = p.x * next.y - next.x * p.y;
						area += cross;
						cx += (p.x + next.x) * cross;
						cy += (p.y + next.y) * cross;
					}
					return Math.abs(area) > 2 ? [{ x: cx / (3 * area), y: cy / (3 * area) }] : [];
				});
				const top = Math.max(...glyph.geometry.toBezArcs().flatMap(c => c.flatMap(a => [glyph.gizmo.unapply(a.a).y, glyph.gizmo.unapply(a.d).y])));
				assert.ok(components.length, `${slope} ${weight} ${prefix}.${body}${ending}: no visible serif`);
				for (const p of components) {
					assert.ok(index % 2 === 0 ? p.x < para.width / 2 : p.x > para.width / 2, `${slope} ${weight} ${prefix}.${body}${ending}: wrong side`);
					assert.ok(index < 2 ? p.y > top * 0.65 : p.y < top * 0.35, `${slope} ${weight} ${prefix}.${body}${ending}: wrong height ${p.y}/${top}`);
				}
			}
		}
	}
});

test("Zhe corner bitmasks combine the selected serifs independently", async () => {
	await Geometry.Init();
	const makePara = await getParametersT({ paramsDir });
	for (const slope of ["upright", "italic"]) for (const weight of [120, 400, 900]) {
		const para = makePara({
			shape: { serifs: "sans", spacing: "normal", weight, width: 500, slope, slopeAngle: slope === "italic" ? 9.4 : 0 },
			menu: { family: "Zhe serif combinations", version: "34.9.0", width: 5, slope, weight: 400 },
			featureControl: { noCvSs: true, noLigation: true },
		});
		const names = ["cyrl/Zhe", "cyrl/zhe"].flatMap(prefix =>
			Array.from({ length: 16 }, (_, mask) => `${prefix}.straight${serifVariant(mask)[1]}`));
		const { glyphStore } = buildGlyphs(para, {
			blockIsNeeded: id => id === "Letter-Cyrillic-Zhe",
			glyphIsNeeded: id => names.includes(id),
		});
		for (const prefix of ["cyrl/Zhe", "cyrl/zhe"]) {
			const areas = Array.from({ length: 16 }, (_, mask) => {
				const glyph = glyphStore.queryByNameEnsured(`${prefix}.straight${serifVariant(mask)[1]}`);
				const contours = new Geometry.SimplifyGeometry(glyph.geometry, glyph.gizmo, true).toBezArcs();
				return Math.abs(contours.reduce((sum, contour) => {
					const points = contour.flatMap(arc => Array.from({ length: 24 }, (_, i) => glyph.gizmo.unapply(arc.eval(i / 24))));
					return sum + points.reduce((area, p, i) => {
						const q = points[(i + 1) % points.length];
						return area + p.x * q.y - q.x * p.y;
					}, 0) / 2;
				}, 0));
			});
			const deltas = [1, 2, 4, 8].map(mask => areas[mask] - areas[0]);
			for (const delta of deltas) assert.ok(delta > 5, `${slope} ${weight} ${prefix}: invisible serif`);
			for (let mask = 1; mask < 16; mask++) {
				const expected = deltas.reduce((sum, delta, bit) => sum + (mask & (1 << bit) ? delta : 0), 0);
				const actual = areas[mask] - areas[0];
				assert.ok(Math.abs(actual - expected) < Math.max(10, expected * 0.02),
					`${slope} ${weight} ${prefix} mask ${mask}: ${actual} vs ${expected}`);
			}
		}
	}
});

test("Zhe descenders replace the bottom-right serif without losing other serifs", async () => {
	await Geometry.Init();
	const makePara = await getParametersT({ paramsDir });
	for (const slope of ["upright", "italic"]) for (const weight of [120, 400, 900]) {
		const para = makePara({
			shape: { serifs: "sans", spacing: "normal", weight, width: 500, slope, slopeAngle: slope === "italic" ? 9.4 : 0 },
			menu: { family: "Zhe descender", version: "34.9.0", width: 5, slope, weight: 400 },
			featureControl: { noCvSs: true, noLigation: true },
		});
		const names = ["cyrl/ZheDescender", "cyrl/zheDescender", "cyrl/Zhe", "cyrl/zhe"].flatMap(prefix =>
			Array.from({ length: 16 }, (_, mask) => `${prefix}.straight${serifVariant(mask)[1]}`));
		const { glyphStore } = buildGlyphs(para, {
			blockIsNeeded: id => id === "Letter-Cyrillic-Zhe",
			glyphIsNeeded: id => names.includes(id),
		});
		for (const prefix of ["cyrl/ZheDescender", "cyrl/zheDescender"]) for (let mask = 0; mask < 8; mask++) {
			const glyph = glyphStore.queryByNameEnsured(`${prefix}.straight${serifVariant(mask)[1]}`);
			const withRight = glyphStore.queryByNameEnsured(`${prefix}.straight${serifVariant(mask + 8)[1]}`);
			const contours = new Geometry.BooleanGeometry(TypoGeom.Boolean.ClipType.Xor, [glyph.geometry, withRight.geometry]).toBezArcs();
			let area = 0;
			for (const contour of contours) {
				const points = contour.flatMap(arc => Array.from({ length: 16 }, (_, i) => arc.eval(i / 16)));
				area += Math.abs(points.reduce((sum, p, i) => {
					const q = points[(i + 1) % points.length];
					return sum + p.x * q.y - q.x * p.y;
				}, 0) / 2);
			}
			assert.ok(area < 1, `${slope} ${weight} ${prefix} mask ${mask}: changed area ${area}`);
		}
	}
});

test("Zhe variants and their derived forms build at extreme weights", async () => {
	await Geometry.Init();
	const makePara = await getParametersT({ paramsDir });
	for (const serifs of ["sans", "slab"]) for (const slope of ["upright", "italic"]) for (const weight of [120, 400, 900]) {
		const para = makePara({
			shape: { serifs, spacing: "normal", weight, width: 500, slope, slopeAngle: slope === "italic" ? 9.4 : 0 },
			menu: { family: "Zhe variants", version: "34.9.0", width: 5, slope, weight: 400 },
			featureControl: { noCvSs: true, noLigation: true },
		});
		const names = new Set();
		for (const [, suffix] of [...bodies, ["cursive", "cursive"]]) {
			for (const prefix of ["cyrl/zhe", "cyrl/zheDescender", "cyrl/zhe.BGR", "cyrl/dzzhe.upright/right", "cyrl/dzzhe.italic/right", "cyrl/zhwe/right"])
				names.add(`${prefix}.${suffix}`);
			if (suffix !== "cursive") for (const prefix of ["cyrl/Zhe", "cyrl/ZheDescender", "cyrl/Dzzhe/right", "cyrl/Zhwe/right"])
				names.add(`${prefix}.${suffix}`);
		}
		const { glyphStore } = buildGlyphs(para, {
			blockIsNeeded: id => id === "Letter-Cyrillic-Zhe" || id === "Letter-Cyrillic-Dzzhe-Zhwe",
			glyphIsNeeded: id => names.has(id),
		});
		for (const name of names) {
			const glyph = glyphStore.queryByNameEnsured(name);
			const contours = new Geometry.SimplifyGeometry(glyph.geometry, glyph.gizmo, true).toContours();
			assert.ok(contours.length, `${slope} ${weight} ${name}: empty`);
			assert.ok(contours.flat().every(point => Number.isFinite(point.x) && Number.isFinite(point.y)), `${slope} ${weight} ${name}: nonfinite`);
			if (/^cyrl\/(?:Zhe|zhe)(?:Descender)?\.(?:straight|straightInverse|curly|curlyInverse|symmetricTouching|symmetricConnected|cursiveConnected|cursive|roundedTop|roundedBottom|rounded)$/.test(name)) {
				assert.equal(contours.length, /^cyrl\/zhe(?:Descender)?\.cursive$/.test(name) ? 3 : 1, `${serifs} ${slope} ${weight} ${name}`);
			}
		}
	}
});

test("Zhe descenders follow their leg terminals and replace legacy slab serifs", async () => {
	await Geometry.Init();
	const makePara = await getParametersT({ paramsDir });
	const suffixes = [...bodies.map(([, suffix]) => suffix), "cursive"];
	const fullSerifs = body => ({
		roundedTop: "BottomLeftAndBottomRightSerifed",
		roundedBottom: "TopLeftAndTopRightSerifed",
		rounded: "Serifless",
		cursiveConnected: "Serifless",
		cursive: "Serifless",
	}[body] || "FullSerifed");
	const rightEdgeAt = (glyph, y) => {
		const hits = [];
		const contours = new Geometry.SimplifyGeometry(glyph.geometry, glyph.gizmo, true).toBezArcs();
		for (const contour of contours) for (const arc of contour) {
			let p = glyph.gizmo.unapply(arc.eval(0));
			for (let i = 1; i <= 64; i++) {
				const q = glyph.gizmo.unapply(arc.eval(i / 64));
				if ((p.y <= y && q.y > y) || (p.y > y && q.y <= y))
					hits.push(p.x + (q.x - p.x) * (y - p.y) / (q.y - p.y));
				p = q;
			}
		}
		assert.ok(hits.length, `missing outline at y=${y}`);
		return Math.max(...hits);
	};
	for (const serifs of ["sans", "slab"]) for (const slope of ["upright", "italic"]) for (const weight of [120, 400, 900]) {
		const para = makePara({
			shape: { serifs, spacing: "normal", weight, width: 500, slope, slopeAngle: slope === "italic" ? 9.4 : 0 },
			menu: { family: "Zhe descender alignment", version: "34.9.0", width: 5, slope, weight: 400 },
			featureControl: { noCvSs: true, noLigation: true },
		});
		const names = new Set();
		for (const body of suffixes) for (const lower of [false, true]) {
			if (body === "cursive" && !lower) continue;
			const stem = lower ? "cyrl/zhe" : "cyrl/Zhe";
			for (const ending of ["", "Serifless", fullSerifs(body)]) {
				names.add(`${stem}.${body}${ending}`);
				names.add(`${stem}Descender.${body}${ending}`);
			}
		}
		const { glyphStore } = buildGlyphs(para, {
			blockIsNeeded: id => id === "Letter-Cyrillic-Zhe",
			glyphIsNeeded: id => names.has(id),
		});
		for (const lower of [false, true]) for (const explicit of [false, true]) {
			const stem = lower ? "cyrl/zhe" : "cyrl/Zhe";
			const ending = explicit ? "Serifless" : "";
			const baseEnding = explicit || serifs === "slab" ? "Serifless" : "";
			const referenceBase = glyphStore.queryByNameEnsured(`${stem}.straight${baseEnding}`);
			const referenceDesc = glyphStore.queryByNameEnsured(`${stem}Descender.straight${ending}`);
			const expected = rightEdgeAt(referenceDesc, -0.5) - rightEdgeAt(referenceBase, 0.5);
			const top = Math.max(...referenceBase.geometry.toBezArcs().flatMap(c =>
				c.flatMap(a => [referenceBase.gizmo.unapply(a.a).y, referenceBase.gizmo.unapply(a.d).y])));
			for (const [body, y] of [["roundedTop", 0.5], ["roundedBottom", top - 0.5]]) {
				const rounded = glyphStore.queryByNameEnsured(`${stem}.${body}${baseEnding}`);
				const protrusion = rightEdgeAt(rounded, y) - rightEdgeAt(referenceBase, y);
				assert.ok(Math.abs(protrusion) < 3, `${serifs} ${slope} ${weight} ${stem}.${body}: terminal protrusion ${protrusion}`);
			}
			for (const body of suffixes) {
				if (body === "cursive" && !lower) continue;
				const base = glyphStore.queryByNameEnsured(`${stem}.${body}${baseEnding}`);
				const desc = glyphStore.queryByNameEnsured(`${stem}Descender.${body}${ending}`);
				const offset = rightEdgeAt(desc, -0.5) - rightEdgeAt(base, 0.5);
				assert.ok(Math.abs(offset - expected) < 3, `${serifs} ${slope} ${weight} ${stem}.${body}${ending}: descender offset ${offset} vs ${expected}`);
			}
		}
		if (serifs === "slab") for (const body of suffixes) for (const lower of [false, true]) {
			if (body === "cursive" && !lower) continue;
			const stem = lower ? "cyrl/zheDescender" : "cyrl/ZheDescender";
			const legacy = glyphStore.queryByNameEnsured(`${stem}.${body}`);
			const explicit = glyphStore.queryByNameEnsured(`${stem}.${body}${fullSerifs(body)}`);
			const contours = new Geometry.BooleanGeometry(TypoGeom.Boolean.ClipType.Xor, [legacy.geometry, explicit.geometry]).toBezArcs();
			assert.equal(contours.length, 0, `${slope} ${weight} ${stem}.${body}: legacy serif collides with descender`);
		}
	}
});

test("capital cursive-connected Zhe serifs align with the leg terminals", async () => {
	await Geometry.Init();
	const makePara = await getParametersT({ paramsDir });
	for (const slope of ["upright", "italic"]) for (const weight of [120, 400, 900]) {
		const para = makePara({
			shape: { serifs: "sans", spacing: "normal", weight, width: 500, slope, slopeAngle: slope === "italic" ? 9.4 : 0 },
			menu: { family: "Zhe cursive serif alignment", version: "34.9.0", width: 5, slope, weight: 400 },
			featureControl: { noCvSs: true, noLigation: true },
		});
		const names = ["cyrl/Zhe.cursiveConnectedSerifless", ...placements.map(([, ending]) => `cyrl/Zhe.cursiveConnected${ending}`)];
		const { glyphStore } = buildGlyphs(para, {
			blockIsNeeded: id => id === "Letter-Cyrillic-Zhe",
			glyphIsNeeded: id => names.includes(id),
		});
		const base = glyphStore.queryByNameEnsured(names[0]);
		const baseYs = base.geometry.toBezArcs().flatMap(c => c.flatMap(a => [base.gizmo.unapply(a.a).y, base.gizmo.unapply(a.d).y]));
		for (const [index, name] of names.slice(1).entries()) {
			const glyph = glyphStore.queryByNameEnsured(name);
			const added = new Geometry.BooleanGeometry(TypoGeom.Boolean.ClipType.Difference, [glyph.geometry, base.geometry]).toBezArcs();
			const ys = added.flatMap(c => c.flatMap(a => [glyph.gizmo.unapply(a.a).y, glyph.gizmo.unapply(a.d).y]));
			assert.ok(ys.length, `${slope} ${weight} ${name}: missing serif`);
			const actual = index < 2 ? Math.max(...ys) : Math.min(...ys);
			const expected = index < 2 ? Math.max(...baseYs) : Math.min(...baseYs);
			assert.ok(Math.abs(actual - expected) < 1, `${slope} ${weight} ${name}: serif height ${actual} vs ${expected}`);
		}
	}
});

test("rounded Zhe diagonals extend straight from the central stem", async () => {
	await Geometry.Init();
	const makePara = await getParametersT({ paramsDir });
	for (const slope of ["upright", "italic"]) for (const weight of [120, 400, 900]) {
		const para = makePara({
			shape: { serifs: "sans", spacing: "normal", weight, width: 500, slope, slopeAngle: slope === "italic" ? 9.4 : 0 },
			menu: { family: "Zhe diagonal test", version: "34.9.0", width: 5, slope, weight: 400 },
			featureControl: { noCvSs: true, noLigation: true },
		});
		const names = ["cyrl/Zhe.roundedTop", "cyrl/zhe.roundedTop", "cyrl/Zhe.roundedBottom", "cyrl/zhe.roundedBottom"];
		const { glyphStore } = buildGlyphs(para, {
			blockIsNeeded: id => id === "Letter-Cyrillic-Zhe",
			glyphIsNeeded: id => names.includes(id),
		});
		for (const name of names) {
			const glyph = glyphStore.queryByNameEnsured(name);
			const contours = new Geometry.SimplifyGeometry(glyph.geometry, glyph.gizmo, true).toBezArcs();
			const top = Math.max(...contours.flatMap(c => c.flatMap(a => [glyph.gizmo.unapply(a.a).y, glyph.gizmo.unapply(a.d).y])));
			const crossings = ratio => {
				const y = top * ratio;
				const hits = [];
				for (const contour of contours) for (const arc of contour) {
					let prev = glyph.gizmo.unapply(arc.eval(0));
					for (let i = 1; i <= 64; i++) {
						const next = glyph.gizmo.unapply(arc.eval(i / 64));
						if ((prev.y <= y && next.y > y) || (next.y <= y && prev.y > y))
							hits.push(prev.x + (next.x - prev.x) * (y - prev.y) / (next.y - prev.y));
						prev = next;
					}
				}
				return hits.sort((a, b) => a - b);
			};
			const flipped = name.endsWith("roundedBottom");
			const far = crossings(flipped ? 0.9 : 0.1);
			const near = crossings(flipped ? 0.7 : 0.3);
			assert.equal(far.length, 6, `${slope} ${weight} ${name}: separate stems`);
			const joinX = 2 * near[near.length - 1] - far[far.length - 1];
			assert.ok(Math.abs(joinX - far[3]) < para.width * 0.025, `${slope} ${weight} ${name}: diagonal join ${joinX} vs ${far[3]}`);
			const stemWidth = far[3] - far[2];
			for (const offset of [-0.2, 0.2]) {
				const hits = crossings(0.5 + offset * stemWidth / top);
				for (const x of [far[2] - 0.1 * stemWidth, far[3] + 0.1 * stemWidth]) {
					assert.ok(hits.some((left, i) => i % 2 === 0 && left <= x && x <= hits[i + 1]),
						`${slope} ${weight} ${name}: seam beside central stem`);
				}
			}
		}
	}
});
