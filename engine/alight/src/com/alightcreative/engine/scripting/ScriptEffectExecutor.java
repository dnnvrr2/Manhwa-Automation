package com.alightcreative.engine.scripting;

import com.alightcreative.engine.model.elements.SceneElement;
import com.alightcreative.engine.model.spline.CBKnot;
import com.alightcreative.engine.model.spline.CompoundCubicBSpline;
import com.alightcreative.engine.model.spline.CubicBSpline;

import java.util.List;
import java.util.Objects;

/**
 * Clean-room procedural effect evaluator and script simulation harness matching
 * Alight Motion's built-in procedural effect library (com.alightcreative.app.motion.scene.scripting.builtin).
 */
public class ScriptEffectExecutor {

    /**
     * Executes the procedural "Shake Parts" effect on a vector spline, applying
     * high-frequency Simplex noise perturbations to each anchor knot.
     *
     * @param spline Input compound spline.
     * @param time Current time in seconds.
     * @param frequency Oscillation frequency (Hz).
     * @param magnitude Vibration amplitude in pixels.
     * @param seed Randomization seed.
     * @return New perturbed CompoundCubicBSpline.
     */
    public static CompoundCubicBSpline executeShakeParts(
            CompoundCubicBSpline spline,
            float time,
            float frequency,
            float magnitude,
            float seed) {

        if (spline == null) return null;
        CompoundCubicBSpline result = new CompoundCubicBSpline();
        result.setFillRule(spline.getFillRule());

        int knotIndex = 0;
        for (CubicBSpline contour : spline.getContours()) {
            CubicBSpline perturbedContour = new CubicBSpline(contour.isClosed());
            for (CBKnot knot : contour.getKnots()) {
                double noiseX = AlightMotionMath.simplexNoise2D(knotIndex * 1.7 + seed, time * frequency);
                double noiseY = AlightMotionMath.simplexNoise2D(knotIndex * 2.3 + seed + 50.0, time * frequency);

                float dx = (float) (noiseX * magnitude);
                float dy = (float) (noiseY * magnitude);

                CBKnot perturbed = new CBKnot(
                        knot.x + dx,
                        knot.y + dy,
                        knot.inX + dx,
                        knot.inY + dy,
                        knot.outX + dx,
                        knot.outY + dy
                );
                perturbedContour.addKnot(perturbed);
                knotIndex++;
            }
            result.addContour(perturbedContour);
        }

        return result;
    }

    /**
     * Executes the procedural "Move Along Path" effect, sampling a path spline
     * to calculate the position and heading angle of an element.
     *
     * @param path Target spline to traverse.
     * @param progress Traversal normalized progress [0.0..1.0].
     * @param context ScriptContext whose location and angle are updated.
     */
    public static void executeMoveAlongPath(CompoundCubicBSpline path, float progress, ScriptContext context) {
        if (path == null || path.getContours().isEmpty() || context == null) return;

        progress = (float) AlightMotionMath.clamp(progress, 0.0, 1.0);
        CubicBSpline contour = path.getContours().get(0);
        List<CBKnot> knots = contour.getKnots();
        if (knots.isEmpty()) return;
        if (knots.size() == 1) {
            context.locationX = knots.get(0).x;
            context.locationY = knots.get(0).y;
            return;
        }

        int segmentCount = contour.isClosed() ? knots.size() : knots.size() - 1;
        float scaledProgress = progress * segmentCount;
        int segIndex = Math.min((int) scaledProgress, segmentCount - 1);
        float localT = scaledProgress - segIndex;

        CBKnot p0 = knots.get(segIndex);
        CBKnot p3 = knots.get((segIndex + 1) % knots.size());

        // Cubic Bézier formula
        float t = localT;
        float u = 1.0f - t;
        float tt = t * t;
        float uu = u * u;
        float uuu = uu * u;
        float ttt = tt * t;

        float x = uuu * p0.x + 3 * uu * t * p0.outX + 3 * u * tt * p3.inX + ttt * p3.x;
        float y = uuu * p0.y + 3 * uu * t * p0.outY + 3 * u * tt * p3.inY + ttt * p3.y;

        // Tangent derivative for angle calculation
        float dx = 3 * uu * (p0.outX - p0.x) + 6 * u * t * (p3.inX - p0.outX) + 3 * tt * (p3.x - p3.inX);
        float dy = 3 * uu * (p0.outY - p0.y) + 6 * u * t * (p3.inY - p0.outY) + 3 * tt * (p3.y - p3.inY);

        context.locationX = x;
        context.locationY = y;
        context.angle = (float) Math.toDegrees(Math.atan2(dy, dx));
    }

    /**
     * Updates an element's runtime transform from an evaluated ScriptContext.
     */
    public static void applyContextToElement(ScriptContext context, SceneElement element) {
        if (context == null || element == null) return;
        element.getTransform().getLocation().setValue(new float[]{context.locationX, context.locationY, context.locationZ});
        element.getTransform().getScale().setValue(new float[]{context.scaleX, context.scaleY});
        element.getTransform().getRotation().setValue(context.angle);
        element.getTransform().getOpacity().setValue(context.alpha);
    }
}
