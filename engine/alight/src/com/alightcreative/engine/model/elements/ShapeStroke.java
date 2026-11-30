package com.alightcreative.engine.model.elements;

import com.alightcreative.engine.model.animation.Keyable;

/** XML path-stroke settings; unimplemented direction/end styles remain representable. */
public final class ShapeStroke {
    private String direction="centered";
    private float endSize=1.5f;
    private Keyable<String> color=new Keyable<>("#ff000000");
    private Keyable<Float> size=new Keyable<>(1f);
    public String getDirection() { return direction; }
    public void setDirection(String value) { direction=value; }
    public float getEndSize() { return endSize; }
    public void setEndSize(float value) { endSize=value; }
    public Keyable<String> getColor() { return color; }
    public void setColor(Keyable<String> value) { color=value; }
    public Keyable<Float> getSize() { return size; }
    public void setSize(Keyable<Float> value) { size=value; }
}
