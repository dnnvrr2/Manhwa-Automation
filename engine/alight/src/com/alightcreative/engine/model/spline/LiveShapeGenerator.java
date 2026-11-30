package com.alightcreative.engine.model.spline;

import com.alightcreative.engine.model.elements.ElementProperty;
import com.alightcreative.engine.model.elements.ShapeElement;

/**
 * Clean-room procedural geometry generator for parametric live shapes,
 * reconstructed from {@code com.alightcreative.app.motion.scene.liveshape}.
 */
public class LiveShapeGenerator {

    // Magic constant for cubic Bézier approximation of a circular quarter-arc: 4/3 * (sqrt(2) - 1)
    private static final float K_BEZIER = 0.5522847498f;

    /**
     * Generates a procedural {@link CompoundCubicBSpline} for a given {@link ShapeElement}.
     */
    public static CompoundCubicBSpline generate(ShapeElement shape) {
        if (shape == null) return new CompoundCubicBSpline();

        String type = shape.getShapeType();
        if (type == null) type = ".roundrect";
        if (type.startsWith("com.alightcreative.shapes.")) {
            type = type.substring("com.alightcreative.shapes.".length() - 1); // e.g. .roundrect
        }

        ElementProperty sizeProp = shape.getProperty("size");
        float[] size = sizeProp != null ? sizeProp.asVec2(new float[]{100f, 100f}) : new float[]{100f, 100f};
        float w = size[0];
        float h = size[1];

        switch (type.toLowerCase()) {
            case ".circle":
            case "circle":
                return generateCircle(Math.min(w, h) / 2f);
            case ".star":
            case "star":
                ElementProperty pointsProp = shape.getProperty("points");
                int points = pointsProp != null ? pointsProp.asInt(5) : 5;
                ElementProperty innerRadProp = shape.getProperty("innerRadius");
                float innerRatio = innerRadProp != null ? innerRadProp.asFloat(0.5f) : 0.5f;
                float outerR = Math.min(w, h) / 2f;
                return generateStar(points, outerR, outerR * innerRatio);
            case ".arrow":
            case "arrow":
                return generateArrow(w, h);
            case ".roundrect":
            case "roundrect":
            default:
                ElementProperty cornerProp = shape.getProperty("cornerRadius");
                float cornerRadius = cornerProp != null ? cornerProp.asFloat(25f) : 25f;
                return generateRoundRect(w, h, cornerRadius);
        }
    }

    /**
     * Generates a rounded rectangle centered at (0,0) with width, height, and corner radius.
     */
    public static CompoundCubicBSpline generateRoundRect(float width, float height, float cornerRadius) {
        CompoundCubicBSpline compound = new CompoundCubicBSpline();
        CubicBSpline spline = new CubicBSpline(true);

        float hw = width / 2f;
        float hh = height / 2f;
        float maxR = Math.min(hw, hh);
        float r = Math.max(0f, Math.min(cornerRadius, maxR));

        if (r <= 0.0001f) {
            // Sharp rectangle: 4 corner knots without tangent handles
            spline.addKnot(new CBKnot(-hw, -hh, -hw, -hh, -hw, -hh));
            spline.addKnot(new CBKnot(hw, -hh, hw, -hh, hw, -hh));
            spline.addKnot(new CBKnot(hw, hh, hw, hh, hw, hh));
            spline.addKnot(new CBKnot(-hw, hh, -hw, hh, -hw, hh));
        } else {
            // 8-knot rounded rectangle with Bézier circular quarter-arcs
            float k = r * K_BEZIER;

            // Top-left arc ending at top edge
            spline.addKnot(new CBKnot(-hw + r, -hh, -hw + r - k, -hh, -hw + r, -hh));
            // Top-right arc starting from top edge
            spline.addKnot(new CBKnot(hw - r, -hh, hw - r, -hh, hw - r + k, -hh));
            // Top-right arc ending at right edge
            spline.addKnot(new CBKnot(hw, -hh + r, hw, -hh + r - k, hw, -hh + r));
            // Bottom-right arc starting from right edge
            spline.addKnot(new CBKnot(hw, hh - r, hw, hh - r, hw, hh - r + k));
            // Bottom-right arc ending at bottom edge
            spline.addKnot(new CBKnot(hw - r, hh, hw - r + k, hh, hw - r, hh));
            // Bottom-left arc starting from bottom edge
            spline.addKnot(new CBKnot(-hw + r, hh, -hw + r, hh, -hw + r - k, hh));
            // Bottom-left arc ending at left edge
            spline.addKnot(new CBKnot(-hw, hh - r, -hw, hh - r + k, -hw, hh - r));
            // Top-left arc starting from left edge
            spline.addKnot(new CBKnot(-hw, -hh + r, -hw, -hh + r, -hw, -hh + r - k));
        }

        compound.addContour(spline);
        return compound;
    }

    /**
     * Generates a 4-knot circle centered at (0,0) with given radius.
     */
    public static CompoundCubicBSpline generateCircle(float radius) {
        CompoundCubicBSpline compound = new CompoundCubicBSpline();
        CubicBSpline spline = new CubicBSpline(true);

        float r = Math.max(0.01f, radius);
        float k = r * K_BEZIER;

        // Top (0, -r)
        spline.addKnot(new CBKnot(0f, -r, -k, -r, k, -r));
        // Right (r, 0)
        spline.addKnot(new CBKnot(r, 0f, r, -k, r, k));
        // Bottom (0, r)
        spline.addKnot(new CBKnot(0f, r, k, r, -k, r));
        // Left (-r, 0)
        spline.addKnot(new CBKnot(-r, 0f, -r, k, -r, -k));

        compound.addContour(spline);
        return compound;
    }

    /**
     * Generates an n-pointed star centered at (0,0).
     */
    public static CompoundCubicBSpline generateStar(int points, float outerRadius, float innerRadius) {
        CompoundCubicBSpline compound = new CompoundCubicBSpline();
        CubicBSpline spline = new CubicBSpline(true);

        int totalKnots = Math.max(3, points) * 2;
        double step = (2.0 * Math.PI) / totalKnots;
        double startAngle = -Math.PI / 2.0; // pointing upwards

        for (int i = 0; i < totalKnots; i++) {
            double angle = startAngle + i * step;
            float rad = (i % 2 == 0) ? outerRadius : innerRadius;
            float x = (float) (Math.cos(angle) * rad);
            float y = (float) (Math.sin(angle) * rad);
            spline.addKnot(new CBKnot(x, y, x, y, x, y));
        }

        compound.addContour(spline);
        return compound;
    }

    /**
     * Generates a forward-pointing arrow centered at (0,0).
     */
    public static CompoundCubicBSpline generateArrow(float width, float height) {
        CompoundCubicBSpline compound = new CompoundCubicBSpline();
        CubicBSpline spline = new CubicBSpline(true);

        float hw = width / 2f;
        float hh = height / 2f;
        float shaftW = height * 0.4f;
        float hShaftW = shaftW / 2f;
        float headStart = hw * 0.3f;

        // Tip (hw, 0)
        spline.addKnot(new CBKnot(hw, 0f, hw, 0f, hw, 0f));
        // Head bottom (headStart, hh)
        spline.addKnot(new CBKnot(headStart, hh, headStart, hh, headStart, hh));
        // Notch bottom (headStart, hShaftW)
        spline.addKnot(new CBKnot(headStart, hShaftW, headStart, hShaftW, headStart, hShaftW));
        // Base bottom (-hw, hShaftW)
        spline.addKnot(new CBKnot(-hw, hShaftW, -hw, hShaftW, -hw, hShaftW));
        // Base top (-hw, -hShaftW)
        spline.addKnot(new CBKnot(-hw, -hShaftW, -hw, -hShaftW, -hw, -hShaftW));
        // Notch top (headStart, -hShaftW)
        spline.addKnot(new CBKnot(headStart, -hShaftW, headStart, -hShaftW, headStart, -hShaftW));
        // Head top (headStart, -hh)
        spline.addKnot(new CBKnot(headStart, -hh, headStart, -hh, headStart, -hh));

        compound.addContour(spline);
        return compound;
    }
}
