package com.alightcreative.engine.scripting;

import java.util.HashMap;
import java.util.Map;

/**
 * Clean-room model representing the global script execution scope injected into
 * V8 when evaluating procedural effects or live shapes.
 */
public class ScriptContext {

    // Geometry / Spatial State
    public float locationX = 0.0f;
    public float locationY = 0.0f;
    public float locationZ = 0.0f;
    public float scaleX = 1.0f;
    public float scaleY = 1.0f;
    public float angle = 0.0f;
    public float alpha = 1.0f;
    public float velocityX = 0.0f;
    public float velocityY = 0.0f;
    public float angularVelocity = 0.0f;

    // Element Visuals & Parameters
    public String fillColor = "#ffffffff";
    public String text = "";
    public final Map<String, Object> params = new HashMap<>();

    // Timing & Timeline State
    public float time = 0.0f;
    public float prevFrameTime = 0.0f;
    public int frame = 0;
    public float duration = 1.0f;
    public int startTime = 0;
    public int endTime = 1000;
    public int inTime = 0;
    public float absTime = 0.0f;
    public boolean animate = true;

    // Application & Render Modes
    public String renderMode = "play"; // "play", "pause", "export", "thumb"
    public String editMode = "none";
    public boolean selected = false;

    public ScriptContext() {}

    public void setParam(String key, Object value) {
        if (key != null) {
            params.put(key, value);
        }
    }

    public Object getParam(String key) {
        return params.get(key);
    }

    public float getParamFloat(String key, float defaultValue) {
        Object val = params.get(key);
        if (val instanceof Number) {
            return ((Number) val).floatValue();
        }
        if (val instanceof String) {
            try {
                return Float.parseFloat((String) val);
            } catch (NumberFormatException ignored) {}
        }
        return defaultValue;
    }
}
