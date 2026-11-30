package com.alightcreative.engine.model.spline;

import java.util.ArrayList;
import java.util.List;

/**
 * A compound spline composed of multiple separate contours (e.g. text glyph outlines with holes).
 */
public class CompoundCubicBSpline {
    public enum FillRule {
        WINDING,
        EVEN_ODD
    }

    private final List<CubicBSpline> contours = new ArrayList<>();
    private FillRule fillRule = FillRule.WINDING;

    public CompoundCubicBSpline() {}

    public List<CubicBSpline> getContours() {
        return contours;
    }

    public void addContour(CubicBSpline spline) {
        contours.add(spline);
    }

    public FillRule getFillRule() {
        return fillRule;
    }

    public void setFillRule(FillRule fillRule) {
        this.fillRule = fillRule;
    }

    public String toSvgPath() {
        StringBuilder sb = new StringBuilder();
        for (CubicBSpline spline : contours) {
            String path = spline.toSvgPath();
            if (!path.isEmpty()) {
                if (sb.length() > 0) sb.append(" ");
                sb.append(path);
            }
        }
        return sb.toString();
    }
}
