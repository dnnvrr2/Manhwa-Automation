package com.alightcreative.engine.model.effects;

import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Objects;

/**
 * Clean-room model for built-in preset configurations defined in &lt;preset&gt;.
 */
public class EffectPreset {

    private final String id;
    private final String name;
    private final float timescale;
    private final String shortCode;
    private final Map<String, String> properties = new LinkedHashMap<>();

    public EffectPreset(String id, String name, float timescale, String shortCode) {
        this.id = Objects.requireNonNull(id, "preset id cannot be null");
        this.name = name != null ? name : id;
        this.timescale = timescale > 0 ? timescale : 1.0f;
        this.shortCode = shortCode != null ? shortCode : "";
    }

    public String getId() {
        return id;
    }

    public String getName() {
        return name;
    }

    public float getTimescale() {
        return timescale;
    }

    public String getShortCode() {
        return shortCode;
    }

    public Map<String, String> getProperties() {
        return Collections.unmodifiableMap(properties);
    }

    public void setProperty(String name, String value) {
        if (name != null) {
            properties.put(name, value != null ? value : "");
        }
    }

    public String getProperty(String name) {
        return properties.get(name);
    }
}
