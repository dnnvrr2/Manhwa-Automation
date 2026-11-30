package com.alightcreative.engine.model.spline;

/**
 * Represents a single Bézier knot with incoming and outgoing control handles.
 */
public class CBKnot {
    public float x, y;
    public float inX, inY;   // Incoming handle (relative or absolute)
    public float outX, outY; // Outgoing handle (relative or absolute)

    public CBKnot(float x, float y) {
        this(x, y, x, y, x, y);
    }

    public CBKnot(float x, float y, float inX, float inY, float outX, float outY) {
        this.x = x;
        this.y = y;
        this.inX = inX;
        this.inY = inY;
        this.outX = outX;
        this.outY = outY;
    }

    public CBKnot copy() {
        return new CBKnot(x, y, inX, inY, outX, outY);
    }
}
