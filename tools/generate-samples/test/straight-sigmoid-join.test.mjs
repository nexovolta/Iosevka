import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { buildGlyphs } from "@iosevka/font-glyphs";
import * as Geometry from "@iosevka/geometry";
import { getParametersT } from "../../../packages/font/src/param/index.mjs";

test("straight sigmoid S horizontal joins meet the diagonal without a spur", async () => {
	await Geometry.Init();
	const make = await getParametersT({ paramsDir: fileURLToPath(new URL("../../../params", import.meta.url)) });
	const names = [
		"SigmoidS.straightNeckTopInwardSerifedBottomInwardSerifed",
		"sigmoidS.straightNeckTopInwardSerifedBottomRounded",
	];
	for (const slope of ["upright", "italic"]) for (const weight of [260, 303, 389, 530, 618, 795, 930]) {
		const para = make({
			shape: { serifs: "sans", spacing: "term", weight, width: 586, slope, slopeAngle: slope === "italic" ? 10 : 0 },
			menu: { family: "Straight S test", version: "34.9.0", width: 5, slope, weight },
			metricOverride: {
				xHeight: 518, cap: 693, sb: "blend(weight, [260, 82], [303, 80], [389, 77], [530, 72], [618, 70], [783, 64], [930, 60])",
				contrast: "blend(weight, [260, 1.044], [530, 1.093], [930, 1.102])",
				archDepth: 192, smallArchDepth: 256, essRatio: 1.12,
			},
			featureControl: { noCvSs: true, noLigation: true },
		});
		const { glyphStore: store } = buildGlyphs(para, {
			blockIsNeeded: id => ["Letter-Latin-S", "Letter-Latin-Sigmoid-S"].includes(id),
			glyphIsNeeded: name => names.includes(name),
		});
		for (const [i, name] of names.entries()) {
			const g = store.queryByNameEnsured(name);
			const joinY = i ? para.xHeight * 0.6 : para.cap * 0.48;
			const contours = new Geometry.SimplifyGeometry(g.geometry, g.gizmo, true).toBezArcs();
			assert.equal(contours.length, 2, `${slope} ${weight} ${name}: disconnected or closed bowl`);
			const arcs = contours.flat().map(arc => ({
				a: g.gizmo.unapply(arc.a),
				b: g.gizmo.unapply(arc.d),
				m: g.gizmo.unapply(arc.eval(0.5)),
			}));
			const horizontal = arcs.filter(({ a, b, m }) =>
				Math.abs(a.y - b.y) < 0.05 && Math.abs(m.y - a.y) < 0.05 &&
				a.y < joinY - 0.3 * para.stroke && a.y > joinY - 1.5 * para.stroke &&
				Math.abs(a.x - b.x) > 10);
			assert.ok(horizontal.some(({ a, b }) => {
				const right = a.x > b.x ? a : b;
				return arcs.some(diagonal => {
					const other = Math.hypot(diagonal.a.x - right.x, diagonal.a.y - right.y) < 0.2
						? diagonal.b
						: Math.hypot(diagonal.b.x - right.x, diagonal.b.y - right.y) < 0.2 ? diagonal.a : null;
					if (!other) return false;
					const dx = other.x - right.x, dy = other.y - right.y;
					const length = Math.hypot(dx, dy);
					return Math.abs(dx) > 10 && Math.abs(dy) > 10 &&
						Math.abs((diagonal.m.x - right.x) * dy - (diagonal.m.y - right.y) * dx) / length < 0.05;
				});
			}), `${slope} ${weight} ${name}: horizontal stroke does not meet the diagonal cleanly`);
		}
	}
});
