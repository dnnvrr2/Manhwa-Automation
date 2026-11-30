package com.alightcreative.engine.model.spline;

import java.util.ArrayList;
import java.util.List;

/**
 * A single continuous cubic Bézier spline contour composed of multiple knots.
 */
public class CubicBSpline {
    private final List<CBKnot> knots = new ArrayList<>();
    private boolean closed = false;

    public CubicBSpline() {}

    public CubicBSpline(boolean closed) {
        this.closed = closed;
    }

    public List<CBKnot> getKnots() {
        return knots;
    }

    public boolean isClosed() {
        return closed;
    }

    public void setClosed(boolean closed) {
        this.closed = closed;
    }

    public void addKnot(CBKnot knot) {
        knots.add(knot);
    }

    public String toSvgPath() {
        if (knots.isEmpty()) return "";
        StringBuilder sb = new StringBuilder();
        CBKnot first = knots.get(0);
        sb.append(String.format("M%.2f,%.2f", first.x, first.y));

        for (int i = 1; i < knots.size(); i++) {
            CBKnot prev = knots.get(i - 1);
            CBKnot curr = knots.get(i);
            sb.append(String.format(" C%.2f,%.2f %.2f,%.2f %.2f,%.2f",
                    prev.outX, prev.outY,
                    curr.inX, curr.inY,
                    curr.x, curr.y));
        }

        if (closed && knots.size() > 1) {
            CBKnot last = knots.get(knots.size() - 1);
            sb.append(String.format(" C%.2f,%.2f %.2f,%.2f %.2f,%.2f Z",
                    last.outX, last.outY,
                    first.inX, first.inY,
                    first.x, first.y));
        }

        return sb.toString();
    }
}
