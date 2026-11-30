package com.alightcreative.engine.model.animation;

import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.List;

/**
 * Clean-room Keyable property wrapper representing either a static constant value
 * or an animated track of discrete keyframes (<kf>).
 */
public class Keyable<T> {
    private T constantValue;
    private final List<Keyframe<T>> keyframes = new ArrayList<>();

    public Keyable(T defaultValue) {
        this.constantValue = defaultValue;
    }

    public boolean isAnimated() {
        return !keyframes.isEmpty();
    }

    public boolean isKeyed() {
        return isAnimated();
    }

    public T getConstantValue() {
        return constantValue;
    }

    public T getValue() {
        return constantValue;
    }

    public void setConstantValue(T constantValue) {
        this.constantValue = constantValue;
    }

    public void setValue(T value) {
        this.constantValue = value;
    }

    public List<Keyframe<T>> getKeyframes() {
        return Collections.unmodifiableList(keyframes);
    }

    public void addKeyframe(Keyframe<T> kf) {
        keyframes.add(kf);
        keyframes.sort(Comparator.comparingDouble(Keyframe::getTime));
    }

    public void removeKeyframe(int index) {
        if (index >= 0 && index < keyframes.size()) {
            keyframes.remove(index);
        }
    }

    public void clearKeyframes() {
        keyframes.clear();
    }

    /**
     * Samples the value at a given point in time using destination-keyframe easing.
     */
    @SuppressWarnings("unchecked")
    public T sample(float time, Interpolator<T> interpolator) {
        if (!isAnimated()) {
            return constantValue;
        }

        if (keyframes.size() == 1) {
            return keyframes.get(0).getValue();
        }

        // Before first keyframe
        if (time <= keyframes.get(0).getTime()) {
            return keyframes.get(0).getValue();
        }

        // After last keyframe
        if (time >= keyframes.get(keyframes.size() - 1).getTime()) {
            return keyframes.get(keyframes.size() - 1).getValue();
        }

        // Binary search or linear search between keyframe intervals
        for (int i = 0; i < keyframes.size() - 1; i++) {
            Keyframe<T> k0 = keyframes.get(i);
            Keyframe<T> k1 = keyframes.get(i + 1);

            if (time >= k0.getTime() && time <= k1.getTime()) {
                float duration = k1.getTime() - k0.getTime();
                float localT = (duration > 0f) ? (time - k0.getTime()) / duration : 0f;
                // Alight Motion evaluates the easing curve defined on the destination keyframe k1
                float easedT = k1.getEasing().evaluate(localT);
                if (interpolator != null) {
                    return interpolator.interpolate(k0.getValue(), k1.getValue(), easedT);
                } else {
                    return (easedT < 0.5f) ? k0.getValue() : k1.getValue();
                }
            }
        }

        return keyframes.get(keyframes.size() - 1).getValue();
    }

    public interface Interpolator<T> {
        T interpolate(T start, T end, float progress);
    }

    public static final Interpolator<Float> FLOAT_INTERPOLATOR =
            (start, end, progress) -> start + (end - start) * progress;

    public static final Interpolator<float[]> VEC2_INTERPOLATOR = (start, end, progress) -> new float[]{
            start[0] + (end[0] - start[0]) * progress,
            start[1] + (end[1] - start[1]) * progress
    };

    /**
     * Interpolator for 3-component float arrays (e.g. location [x, y, z]).
     */
    public static final Interpolator<float[]> VEC3_INTERPOLATOR = (start, end, progress) -> new float[]{
            start[0] + (end[0] - start[0]) * progress,
            start[1] + (end[1] - start[1]) * progress,
            start.length > 2 && end.length > 2
                    ? start[2] + (end[2] - start[2]) * progress : 0f
    };
}
