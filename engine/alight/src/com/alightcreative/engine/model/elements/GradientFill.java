package com.alightcreative.engine.model.elements;

/** Two-color gradient XML data; the reference renderer maps coordinates to local bounds. */
public final class GradientFill {
    private String type="linear";
    private String startColor="#ff000000", endColor="#ffffffff";
    private float[] start={0,0}, end={1,1};
    public String getType() { return type; }
    public void setType(String value) { type=value; }
    public String getStartColor() { return startColor; }
    public void setStartColor(String value) { startColor=value; }
    public String getEndColor() { return endColor; }
    public void setEndColor(String value) { endColor=value; }
    public float[] getStart() { return start; }
    public void setStart(float[] value) { start=value.clone(); }
    public float[] getEnd() { return end; }
    public void setEnd(float[] value) { end=value.clone(); }
}
