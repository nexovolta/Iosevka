import {
	BooleanGeometry,
	ContourSetGeometry,
	SimplifyGeometry,
	TransformedGeometry,
} from "@iosevka/geometry";
import { Point } from "@iosevka/geometry/point";
import { Transform } from "@iosevka/geometry/transform";
import * as TypoGeom from "typo-geom";

const intersection = (...parts) =>
	new BooleanGeometry(TypoGeom.Boolean.ClipType.Intersection, parts);
const union = (...parts) => new BooleanGeometry(TypoGeom.Boolean.ClipType.Union, parts);

function polygon(gizmo, points) {
	const closed = [...points, points[0]].map(([x, y]) =>
		Point.transformedXY(gizmo, Point.Type.Corner, x, y),
	);
	return new ContourSetGeometry([closed]);
}

function crossings(gizmo, contours, y) {
	const hits = [];
	for (const contour of contours)
		for (const arc of contour) {
			let a = gizmo.unapply(arc.eval(0));
			for (let i = 1; i <= 80; i++) {
				const b = gizmo.unapply(arc.eval(i / 80));
				// Adjacent segments can differ by roundoff at a shared endpoint.
				const ay = Math.abs(a.y - y) < 1e-7 ? 0 : a.y - y;
				const by = Math.abs(b.y - y) < 1e-7 ? 0 : b.y - y;
				if ((ay <= 0 && by > 0) || (by <= 0 && ay > 0)) {
					hits.push(a.x - ((b.x - a.x) * ay) / (by - ay));
				}
				a = b;
			}
		}
	return hits.sort((a, b) => a - b);
}

function tangent(gizmo, contours, apex, targetSlope, direction, inner, reverse, height) {
	const hits = [];
	const boundaryHits = [];
	const point = (arc, t) => gizmo.unapply(arc.eval(t));
	const measure = (arc, t) => {
		const p = point(arc, t);
		const a = point(arc, Math.max(0, t - 0.0001));
		const b = point(arc, Math.min(1, t + 0.0001));
		const dx = b.x - a.x;
		const dy = b.y - a.y;
		return targetSlope === null
			? dx * (p.y - apex.y) - dy * (p.x - apex.x)
			: dx - targetSlope * dy;
	};
	const consider = (p, candidates = hits) => {
		if (direction * (p.y - apex.y) < height * 0.04) return;
		const xs = crossings(gizmo, contours, p.y);
		const side = reverse ? xs.slice(-2).reverse() : xs.slice(0, 2);
		if (side.length === 2 && Math.abs(side[inner ? 1 : 0] - p.x) < 1) candidates.push(p);
	};
	for (const contour of contours) {
		for (let index = 0; index < contour.length; index++) {
			const arc = contour[index];
			let a = 0;
			let fa = measure(arc, a);
			for (let i = 1; i <= 80; i++) {
				const b = i / 80;
				const fb = measure(arc, b);
				if (fa * fb < 0) {
					let lo = a;
					let hi = b;
					let flo = fa;
					for (let k = 0; k < 30; k++) {
						const mid = (lo + hi) / 2;
						const fm = measure(arc, mid);
						if (flo * fm <= 0) hi = mid;
						else {
							lo = mid;
							flo = fm;
						}
					}
					consider(point(arc, (lo + hi) / 2));
				}
				a = b;
				fa = fb;
			}
			const next = contour[(index + 1) % contour.length];
			const end = point(arc, 1);
			const start = point(next, 0);
			const before = point(arc, 0.9999);
			const after = point(next, 0.0001);
			const dx1 = end.x - before.x;
			const dy1 = end.y - before.y;
			const dx2 = after.x - start.x;
			const dy2 = after.y - start.y;
			const lengths = Math.hypot(dx1, dy1) * Math.hypot(dx2, dy2);
			// Simplification can split a smooth tangent into nearly collinear Bezier segments.
			if (
				lengths > 0 &&
				Math.hypot(end.x - start.x, end.y - start.y) < 0.02 &&
				dx1 * dx2 + dy1 * dy2 > 0 &&
				Math.abs(dx1 * dy2 - dy1 * dx2) <= lengths * 0.015 &&
				measure(arc, 1) * measure(next, 0) <= 0
			) {
				consider({ x: (end.x + start.x) / 2, y: (end.y + start.y) / 2 }, boundaryHits);
			}
		}
	}
	if (!hits.length) hits.push(...boundaryHits);
	if (!hits.length)
		throw new Error(
			`Diamond arc: no ${inner ? "inner" : "outer"} tangent in direction ${direction}`,
		);
	hits.sort((a, b) => direction * (a.y - b.y));
	return hits[0];
}

function sampleX(gizmo, contours, count) {
	return contours.flatMap(contour =>
		contour.flatMap(arc =>
			Array.from({ length: count }, (_, i) => gizmo.unapply(arc.eval(i / count)).x),
		),
	);
}

/**
 * Make a mask inside the outer edge of a diamond stem, to prevent crossbar protrusions.
 * The supplied glyph is replaced in place.
 * @param {import("@iosevka/glyph").Glyph} glyph Diamond C-shaped guide.
 * @param {number} top Top design-space bound.
 * @param {number} bot Bottom design-space bound.
 * @param {boolean} reverse Whether the stem is on the right.
 * @returns {import("@iosevka/glyph").Glyph} The glyph containing the mask.
 * @throws {Error} If the guide is empty or has invalid bounds.
 */
export function makeEStemMask(glyph, top, bot, reverse) {
	const gizmo = glyph.gizmo;
	const contours = new SimplifyGeometry(glyph.geometry, gizmo, true).toBezArcs();
	const xs = sampleX(gizmo, contours, 80);
	const far = reverse ? -10000 : 10000;
	const edge = reverse ? Math.max(...xs) : Math.min(...xs);
	if (!Number.isFinite(edge) || !(top > bot)) throw new Error("Invalid diamond E stem");
	const side = [];
	for (let j = 0; j <= 100; j++) {
		const y = bot + ((top - bot) * j) / 100;
		const hits = crossings(gizmo, contours, y);
		// At the top and bottom extremes there may be no horizontal intersection.
		const outer = hits.length >= 2 ? (reverse ? hits[hits.length - 1] : hits[0]) : edge;
		side.push([outer + (reverse ? -2 : 2), y]);
	}
	glyph.geometry = polygon(gizmo, [
		[side[0][0], -10000],
		...side,
		[side[side.length - 1][0], 10000],
		[far, 10000],
		[far, -10000],
	]);
	return glyph;
}

/**
 * Extend the rounded E crossbar to the diamond stem without retaining the rounded side.
 * The extension matches the source crossbar at the split and terminates inside the stem.
 * @param {import("@iosevka/glyph").Glyph} source Rounded E source, replaced with the extension.
 * @param {import("@iosevka/glyph").Glyph} spine Diamond C-shaped guide.
 * @param {number} split Design-space horizontal split coordinate.
 * @param {number} yBar Design-space bottom coordinate of the crossbar.
 * @param {number} stroke Crossbar stroke width.
 * @param {boolean} reverse Whether the stem is on the right.
 * @returns {import("@iosevka/glyph").Glyph} The glyph containing the extension.
 * @throws {Error} If the crossbar or stem cannot be located or joined.
 */
export function makeEBarExtension(source, spine, split, yBar, stroke, reverse) {
	const gizmo = source.gizmo;
	const sourceContours = new SimplifyGeometry(source.geometry, gizmo, true).toBezArcs();
	const spineContours = new SimplifyGeometry(spine.geometry, gizmo, true).toBezArcs();
	const vertical = x => {
		const ys = [];
		for (const contour of sourceContours) {
			for (const arc of contour) {
				const point = t => gizmo.unapply(arc.eval(t));
				let a = point(0);
				for (let i = 1; i <= 160; i++) {
					const b = point(i / 160);
					if ((a.x <= x && b.x > x) || (b.x <= x && a.x > x)) {
						let lo = (i - 1) / 160;
						let hi = i / 160;
						for (let k = 0; k < 30; k++) {
							const mid = (lo + hi) / 2;
							if (point(mid).x <= x === a.x <= x) lo = mid;
							else hi = mid;
						}
						ys.push(point((lo + hi) / 2).y);
					}
					a = b;
				}
			}
		}
		ys.sort((a, b) => a - b);
		let best = null;
		for (let i = 0; i + 1 < ys.length; i += 2) {
			const score = Math.abs((ys[i] + ys[i + 1]) / 2 - (yBar + stroke / 2));
			if (!best || score < best.score) best = { lower: ys[i], upper: ys[i + 1], score };
		}
		if (!best) throw new Error("Cannot find rounded E crossbar");
		return best;
	};
	const xJoin = split + (reverse ? -2 : 2);
	const here = vertical(xJoin);
	const ahead = vertical(xJoin + (reverse ? -0.5 : 0.5));
	const yslopeLow = (ahead.lower - here.lower) / (reverse ? -0.5 : 0.5);
	const yslopeHigh = (ahead.upper - here.upper) / (reverse ? -0.5 : 0.5);
	const edges = crossings(gizmo, spineContours, (here.lower + here.upper) / 2);
	if (edges.length < 2) throw new Error("Cannot find diamond E stem");
	const outer = reverse ? edges[edges.length - 1] : edges[0];
	const inner = reverse ? edges[edges.length - 2] : edges[1];
	const xStem = outer + (inner - outer) * 0.5;
	const dx = xStem - xJoin;
	const lowStem = here.lower + yslopeLow * dx * 0.5;
	const highStem = here.upper + yslopeHigh * dx * 0.5;
	if (
		![xStem, lowStem, highStem, yslopeLow, yslopeHigh].every(Number.isFinite) ||
		lowStem >= highStem
	)
		throw new Error("Invalid rounded E crossbar extension");
	const p = (type, x, y) => Point.transformedXY(gizmo, type, x, y);
	const cs = Point.Type.CubicStart;
	const ce = Point.Type.CubicEnd;
	const c = Point.Type.Corner;
	source.geometry = new ContourSetGeometry([
		[
			p(c, xJoin, here.lower),
			p(cs, xJoin + dx / 3, here.lower + (yslopeLow * dx) / 3),
			p(ce, xStem - dx / 3, lowStem),
			p(c, xStem, lowStem),
			p(c, xStem, highStem),
			p(cs, xStem - dx / 3, highStem),
			p(ce, xJoin + dx / 3, here.upper + (yslopeHigh * dx) / 3),
			p(c, xJoin, here.upper),
			p(c, xJoin, here.lower),
		],
	]);
	return source;
}

/**
 * Compress an E source by the same inset as its rounded C guide before replacing the side.
 * @param {import("@iosevka/glyph").Glyph} glyph E source to modify in place.
 * @param {import("@iosevka/glyph").Glyph} guide Corresponding rounded C-shaped glyph.
 * @param {number} top Top design-space bound.
 * @param {number} bot Bottom design-space bound.
 * @param {boolean} reverse Whether the stem is on the right.
 * @returns {import("@iosevka/glyph").Glyph} The compressed E source.
 * @throws {Error} If the guide has invalid geometry.
 */
export function alignEToDiamond(glyph, guide, top, bot, reverse) {
	const gizmo = guide.gizmo;
	const contours = new SimplifyGeometry(guide.geometry, gizmo, true).toBezArcs();
	const xs = sampleX(gizmo, contours, 80);
	const left = Math.min(...xs);
	const right = Math.max(...xs);
	const edges = crossings(gizmo, contours, bot + (top - bot) * 0.35);
	if (edges.length < 2 || !(right > left) || !(top > bot)) throw new Error("Invalid E guide");
	const width = reverse ? edges[edges.length - 1] - edges[edges.length - 2] : edges[1] - edges[0];
	const scale = 1 - diamondArcInset(right - left, width) / (right - left);
	const anchor = reverse ? left : right;
	const transform = Transform.Combine(
		glyph.gizmo.inverse(),
		new Transform(scale, 0, 0, 1, anchor * (1 - scale), 0),
		glyph.gizmo,
	);
	glyph.geometry = TransformedGeometry.create(transform, glyph.geometry);
	return glyph;
}

/**
 * Calculate the horizontal inset used to fit a diamond body within a rounded body's width.
 * @param {number} width Width of the rounded body.
 * @param {number} strokeWidth Horizontal thickness of the side stroke.
 * @returns {number} Horizontal inset.
 */
export function diamondArcInset(width, strokeWidth) {
	return (width - strokeWidth) * 0.08;
}

/**
 * Replace one side of a rounded glyph body with tangent straight diagonals joined to its curves.
 * The rounded caps and terminals are retained using overlapping masks. Coordinates are measured in
 * the glyph's untransformed design space; the glyph's geometry is replaced in place.
 * @param {import("@iosevka/glyph").Glyph} glyph Rounded source glyph to modify.
 * @param {number} top Top design-space bound of the body.
 * @param {number} bot Bottom design-space bound of the body.
 * @param {boolean} reverse Whether to construct the right side instead of the left side.
 * @param {boolean} [openTop=false] Extend the upper diagonal without preserving the upper cap.
 * @param {boolean} [bodyAlreadyInset=false] Skip compression when the source is already inset.
 * @returns {import("@iosevka/glyph").Glyph} The same glyph with its geometry replaced.
 * @throws {Error} If the body is invalid or suitable tangent joins cannot be found.
 */
export function makeDiamondArc(
	glyph,
	top,
	bot,
	reverse,
	openTop = false,
	bodyAlreadyInset = false,
) {
	const gizmo = glyph.gizmo;
	const height = top - bot;
	const original = new SimplifyGeometry(glyph.geometry, gizmo, true).toBezArcs();
	const xs = sampleX(gizmo, original, 80);
	const left = Math.min(...xs);
	const right = Math.max(...xs);
	const centerEdges = crossings(gizmo, original, bot + height * 0.35);
	if (centerEdges.length < 2 || !(right > left) || !(height > 0)) {
		throw new Error("Diamond arc: invalid rounded body");
	}
	const width = reverse
		? centerEdges[centerEdges.length - 1] - centerEdges[centerEdges.length - 2]
		: centerEdges[1] - centerEdges[0];
	const inset = diamondArcInset(right - left, width);
	const scale = bodyAlreadyInset ? 1 : 1 - inset / (right - left);
	const anchor = reverse ? left : right;
	const compression = new Transform(scale, 0, 0, 1, anchor * (1 - scale), 0);
	const transform = Transform.Combine(gizmo.inverse(), compression, gizmo);
	const source = TransformedGeometry.create(transform, glyph.geometry);
	const contours = new SimplifyGeometry(source, gizmo, true).toBezArcs();
	const edges = crossings(gizmo, contours, bot + height * 0.35);
	if (edges.length < 2) throw new Error("Diamond arc: invalid compressed body");
	const side = reverse ? edges.slice(-2).reverse() : edges.slice(0, 2);
	const allX = sampleX(gizmo, contours, 12);
	const delta = Math.max(
		1,
		diamondArcInset(Math.max(...allX) - Math.min(...allX), Math.abs(side[1] - side[0])),
	);
	const apex = {
		x: reverse ? Math.max(...allX) + delta : Math.min(...allX) - delta,
		y: bot + height * 0.5 + 0.13,
	};
	const topOuter = tangent(gizmo, contours, apex, null, 1, false, reverse, height);
	const botOuter = tangent(gizmo, contours, apex, null, -1, false, reverse, height);
	const topSlope = (topOuter.x - apex.x) / (topOuter.y - apex.y);
	const botSlope = (botOuter.x - apex.x) / (botOuter.y - apex.y);
	const topInner = tangent(gizmo, contours, apex, topSlope, 1, true, reverse, height);
	const botInner = tangent(gizmo, contours, apex, botSlope, -1, true, reverse, height);
	const innerY =
		(botInner.x - topInner.x + topSlope * topInner.y - botSlope * botInner.y) /
		(topSlope - botSlope);
	const inner = { x: topInner.x + topSlope * (innerY - topInner.y), y: innerY };
	if (![topSlope, botSlope, inner.x, inner.y].every(Number.isFinite)) {
		throw new Error("Diamond arc: invalid diagonal intersection");
	}

	const limit = 10000;
	const seam = (outer, inside, upper) => {
		const slope = (inside.y - outer.y) / (inside.x - outer.x);
		if (!Number.isFinite(slope)) throw new Error("Diamond arc: vertical join seam");
		const overlap = upper ? -1 : 1;
		const yLeft = outer.y + slope * (-limit - outer.x) + overlap;
		const yRight = outer.y + slope * (limit - outer.x) + overlap;
		const yFar = (upper ? 1 : -1) * (limit + Math.max(Math.abs(yLeft), Math.abs(yRight)));
		return polygon(gizmo, [
			[-limit, yLeft],
			[limit, yRight],
			[limit, yFar],
			[-limit, yFar],
		]);
	};
	const extend = (start, end, y) => [
		start.x + ((end.x - start.x) * (y - start.y)) / (end.y - start.y),
		y,
	];
	const upper = top + 50;
	const lower = bot - 50;
	const diagonals = polygon(gizmo, [
		extend(apex, topOuter, upper),
		[apex.x, apex.y],
		extend(apex, botOuter, lower),
		extend(inner, botInner, lower),
		[inner.x, inner.y],
		extend(inner, topInner, upper),
	]);
	const bridge = openTop
		? intersection(diagonals, seam(botOuter, botInner, true))
		: intersection(diagonals, seam(topOuter, topInner, false), seam(botOuter, botInner, true));
	const caps = openTop
		? intersection(source, seam(botOuter, botInner, false))
		: union(
				intersection(source, seam(topOuter, topInner, true)),
				intersection(source, seam(botOuter, botInner, false)),
			);
	const join = reverse
		? Math.min(topOuter.x, topInner.x, botOuter.x, botInner.x) -
			Math.max(2, Math.abs(topOuter.x - topInner.x) * 0.15)
		: Math.max(topOuter.x, topInner.x, botOuter.x, botInner.x) +
			Math.max(2, Math.abs(topOuter.x - topInner.x) * 0.15);
	const far = reverse ? -limit : limit;
	const terminals = polygon(gizmo, [
		[join, -limit],
		[far, -limit],
		[far, openTop ? apex.y : limit],
		[join, openTop ? apex.y : limit],
	]);
	glyph.geometry = union(caps, bridge, intersection(source, terminals));
	return glyph;
}
