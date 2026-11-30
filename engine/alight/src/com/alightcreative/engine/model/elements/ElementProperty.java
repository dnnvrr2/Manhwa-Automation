package com.alightcreative.engine.model.elements;

import com.alightcreative.engine.model.animation.Keyable;

import java.util.Objects;

/**
 * Clean-room representation of dynamic live shape/effect properties
 * serialized as {@code <property name="..." type="..." value="..."/>}
 * or with keyframes {@code <property name="..." type="..."> <kf ... /> </property>}.
 */
public class ElementProperty {

    private final String name;
    private final String type;
    private String value;
    private Keyable<?> keyable;

    public ElementProperty(String name, String type, String value) {
        this(name, type, value, null);
    }

    public ElementProperty(String name, String type, Keyable<?> keyable) {
        this(name, type, null, keyable);
    }

    public ElementProperty(String name, String type, String value, Keyable<?> keyable) {
        this.name = Objects.requireNonNull(name, "name cannot be null");
        this.type = type != null ? type : "string";
        this.value = value;
        this.keyable = keyable;
    }

    public boolean isKeyed() {
        return keyable != null && keyable.isKeyed();
    }

    public Keyable<?> getKeyable() {
        return keyable;
    }

    public void setKeyable(Keyable<?> keyable) {
        this.keyable = keyable;
    }

    public String getName() {
        return name;
    }

    public String getType() {
        return type;
    }

    public String getValue() {
        return value;
    }

    public void setValue(String value) {
        this.value = value;
    }

    public float asFloat(float fallback) {
        try {
            return Float.parseFloat(value);
        } catch (Exception e) {
            return fallback;
        }
    }

    public int asInt(int fallback) {
        try {
            return Integer.parseInt(value);
        } catch (Exception e) {
            return fallback;
        }
    }

    public float[] asVec2(float[] fallback) {
        if (value == null) return fallback;
        String[] parts = value.split(",");
        if (parts.length >= 2) {
            try {
                return new float[]{Float.parseFloat(parts[0].trim()), Float.parseFloat(parts[1].trim())};
            } catch (Exception ignored) {}
        }
        return fallback;
    }

    @Override
    public boolean equals(Object o) {
        if (this == o) return true;
        if (!(o instanceof ElementProperty)) return false;
        ElementProperty that = (ElementProperty) o;
        return Objects.equals(name, that.name) &&
                Objects.equals(type, that.type) &&
                Objects.equals(value, that.value);
    }

    @Override
    public int hashCode() {
        return Objects.hash(name, type, value);
    }
}
