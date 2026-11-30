package com.alightcreative.engine.model.elements;

import com.alightcreative.engine.model.animation.Keyable;
import com.alightcreative.engine.model.spline.CompoundCubicBSpline;

/**
 * Clean-room model for {@code <shape>} elements.
 */
public class ShapeElement extends SceneElement {

    public static final String TAG = "shape";

    private String shapeType = ".roundrect";
    private Keyable<String> fillColor = new Keyable<>("#ffffffff");
    private CompoundCubicBSpline path;
    private String svgPath;
    private GradientFill gradient;
    private final java.util.List<ShapeStroke> strokes=new java.util.ArrayList<>();

    public GradientFill getGradient() { return gradient; }
    public void setGradient(GradientFill value) { gradient=value; }
    public java.util.List<ShapeStroke> getStrokes() { return strokes; }

    public ShapeElement(long id, int startTime, int endTime) {
        super(id, TAG, startTime, endTime);
        this.fillType = "color";
    }

    @Override
    public ElementCapability getCapabilities() {
        return ElementCapability.SHAPE;
    }

    public String getShapeType() {
        return shapeType;
    }

    public void setShapeType(String shapeType) {
        this.shapeType = shapeType;
    }

    public Keyable<String> getFillColor() {
        return fillColor;
    }

    public void setFillColor(Keyable<String> fillColor) {
        if (fillColor != null) {
            this.fillColor = fillColor;
        }
    }

    public CompoundCubicBSpline getPath() {
        return path;
    }

    public void setPath(CompoundCubicBSpline path) {
        this.path = path;
    }

    public String getSvgPath() {
        return svgPath;
    }

    public void setSvgPath(String svgPath) {
        this.svgPath = svgPath;
    }
}
