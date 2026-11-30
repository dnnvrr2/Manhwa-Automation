package com.alightcreative.engine.model.spline;

import com.alightcreative.engine.model.animation.Easing;

import java.util.List;

/**
 * Clean-room vector spline interpolator and morphing engine,
 * reconstructed from {@code KeyableCompoundCubicBSpline} and {@code CubicBSplineKt}.
 */
public class SplineMorpher {

    /**
     * Morphs between two compound cubic splines at normalized progress {@code t} (0.0 to 1.0).
     */
    public static CompoundCubicBSpline morph(CompoundCubicBSpline a, CompoundCubicBSpline b, float t) {
        return morph(a, b, t, Easing.LINEAR);
    }

    /**
     * Morphs between two compound cubic splines with custom easing.
     */
    public static CompoundCubicBSpline morph(CompoundCubicBSpline a, CompoundCubicBSpline b, float t, Easing easing) {
        if (a == null && b == null) return new CompoundCubicBSpline();
        if (a == null) return b;
        if (b == null) return a;

        float easedT = easing != null ? easing.evaluate(t) : t;
        if (easedT <= 0.0f) return a;
        if (easedT >= 1.0f) return b;

        CompoundCubicBSpline result = new CompoundCubicBSpline();
        result.setFillRule(a.getFillRule());

        List<CubicBSpline> contoursA = a.getContours();
        List<CubicBSpline> contoursB = b.getContours();

        int maxContours = Math.max(contoursA.size(), contoursB.size());
        for (int c = 0; c < maxContours; c++) {
            CubicBSpline cA = c < contoursA.size() ? contoursA.get(c) : contoursA.get(contoursA.size() - 1);
            CubicBSpline cB = c < contoursB.size() ? contoursB.get(c) : contoursB.get(contoursB.size() - 1);
            result.addContour(morphContour(cA, cB, easedT));
        }

        return result;
    }

    private static CubicBSpline morphContour(CubicBSpline a, CubicBSpline b, float t) {
        CubicBSpline result = new CubicBSpline(a.isClosed() || b.isClosed());

        List<CBKnot> knotsA = a.getKnots();
        List<CBKnot> knotsB = b.getKnots();

        if (knotsA.isEmpty() && knotsB.isEmpty()) return result;
        if (knotsA.isEmpty()) return b;
        if (knotsB.isEmpty()) return a;

        int countA = knotsA.size();
        int countB = knotsB.size();

        if (countA == countB) {
            // Direct 1:1 knot interpolation
            for (int i = 0; i < countA; i++) {
                result.addKnot(lerpKnot(knotsA.get(i), knotsB.get(i), t));
            }
        } else {
            // Resample/map knots proportionally across indices
            int targetCount = Math.max(countA, countB);
            for (int i = 0; i < targetCount; i++) {
                float normIdx = (float) i / (float) (targetCount - 1);
                CBKnot kA = sampleKnotAt(knotsA, normIdx);
                CBKnot kB = sampleKnotAt(knotsB, normIdx);
                result.addKnot(lerpKnot(kA, kB, t));
            }
        }

        return result;
    }

    private static CBKnot lerpKnot(CBKnot a, CBKnot b, float t) {
        float x = lerp(a.x, b.x, t);
        float y = lerp(a.y, b.y, t);
        float inX = lerp(a.inX, b.inX, t);
        float inY = lerp(a.inY, b.inY, t);
        float outX = lerp(a.outX, b.outX, t);
        float outY = lerp(a.outY, b.outY, t);
        return new CBKnot(x, y, inX, inY, outX, outY);
    }

    private static CBKnot sampleKnotAt(List<CBKnot> knots, float normalizedIndex) {
        if (knots.size() == 1) return knots.get(0);
        float scaled = normalizedIndex * (knots.size() - 1);
        int idx = (int) Math.floor(scaled);
        float frac = scaled - idx;
        if (idx >= knots.size() - 1) {
            return knots.get(knots.size() - 1);
        }
        return lerpKnot(knots.get(idx), knots.get(idx + 1), frac);
    }

    private static float lerp(float a, float b, float t) {
        return a + (b - a) * t;
    }
}
