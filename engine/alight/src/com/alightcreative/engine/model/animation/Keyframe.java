package com.alightcreative.engine.model.animation;

/**
 * Represents a single keyframe point in the timeline (<kf t="..." v="..." e="...">).
 *
 * @param <T> The value type (Float, float[], etc.)
 */
public class Keyframe<T> {
    private final float time;       // Time in seconds (or fractional scene units)
    private final T value;          // Value at this keyframe
    private final Easing easing;    // Easing curve leading into this keyframe

    public Keyframe(float time, T value, Easing easing) {
        this.time = time;
        this.value = value;
        this.easing = easing != null ? easing : Easing.LINEAR;
    }

    public float getTime() {
        return time;
    }

    public T getValue() {
        return value;
    }

    public Easing getEasing() {
        return easing;
    }

    @Override
    public String toString() {
        return "Keyframe{t=" + time + ", v=" + value + ", e=" + easing.toXmlString() + '}';
    }
}
