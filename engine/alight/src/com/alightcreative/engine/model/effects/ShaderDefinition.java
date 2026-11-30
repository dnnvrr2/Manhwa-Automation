package com.alightcreative.engine.model.effects;

import java.util.Objects;

/**
 * Clean-room model for GLSL shader specifications inside an Alight Motion visual effect.
 */
public class ShaderDefinition {

    public enum ShaderType {
        VERTEX,
        FRAGMENT
    }

    public enum Precision {
        LOW,
        MEDIUM,
        HIGH
    }

    private final ShaderType type;
    private final Precision precision;
    private final String group;
    private final String glslSource;

    public ShaderDefinition(ShaderType type, Precision precision, String group, String glslSource) {
        this.type = type != null ? type : ShaderType.FRAGMENT;
        this.precision = precision != null ? precision : Precision.HIGH;
        this.group = group != null ? group : "default";
        this.glslSource = glslSource != null ? glslSource : "";
    }

    public ShaderType getType() {
        return type;
    }

    public Precision getPrecision() {
        return precision;
    }

    public String getGroup() {
        return group;
    }

    public String getGlslSource() {
        return glslSource;
    }

    @Override
    public boolean equals(Object o) {
        if (this == o) return true;
        if (o == null || getClass() != o.getClass()) return false;
        ShaderDefinition that = (ShaderDefinition) o;
        return type == that.type &&
                precision == that.precision &&
                Objects.equals(group, that.group) &&
                Objects.equals(glslSource, that.glslSource);
    }

    @Override
    public int hashCode() {
        return Objects.hash(type, precision, group, glslSource);
    }

    @Override
    public String toString() {
        return "ShaderDefinition{" +
                "type=" + type +
                ", precision=" + precision +
                ", group='" + group + '\'' +
                '}';
    }
}
