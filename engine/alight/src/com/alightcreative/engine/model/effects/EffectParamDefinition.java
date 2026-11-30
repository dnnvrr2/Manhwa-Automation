package com.alightcreative.engine.model.effects;

import java.util.Objects;

/**
 * Clean-room model for tunable parameters defined in an effect's &lt;params&gt; schema.
 */
public class EffectParamDefinition {

    public enum ParamType {
        FLOAT,
        VEC2,
        VEC3,
        VEC4,
        COLOR,
        INT,
        BOOLEAN,
        STRING
    }

    private final String name;
    private final ParamType type;
    private final String defaultValue;
    private final int iterations;
    private final Float minValue;
    private final Float maxValue;

    public EffectParamDefinition(String name, ParamType type, String defaultValue, int iterations, Float minValue, Float maxValue) {
        this.name = Objects.requireNonNull(name, "param name cannot be null");
        this.type = type != null ? type : ParamType.FLOAT;
        this.defaultValue = defaultValue != null ? defaultValue : "0";
        this.iterations = iterations > 0 ? iterations : 1;
        this.minValue = minValue;
        this.maxValue = maxValue;
    }

    public EffectParamDefinition(String name, ParamType type, String defaultValue) {
        this(name, type, defaultValue, 1, null, null);
    }

    public String getName() {
        return name;
    }

    public ParamType getType() {
        return type;
    }

    public String getDefaultValue() {
        return defaultValue;
    }

    public int getIterations() {
        return iterations;
    }

    public Float getMinValue() {
        return minValue;
    }

    public Float getMaxValue() {
        return maxValue;
    }

    @Override
    public boolean equals(Object o) {
        if (this == o) return true;
        if (o == null || getClass() != o.getClass()) return false;
        EffectParamDefinition that = (EffectParamDefinition) o;
        return iterations == that.iterations &&
                Objects.equals(name, that.name) &&
                type == that.type &&
                Objects.equals(defaultValue, that.defaultValue);
    }

    @Override
    public int hashCode() {
        return Objects.hash(name, type, defaultValue, iterations);
    }

    @Override
    public String toString() {
        return "EffectParamDefinition{" +
                "name='" + name + '\'' +
                ", type=" + type +
                ", defaultValue='" + defaultValue + '\'' +
                ", iterations=" + iterations +
                '}';
    }
}
