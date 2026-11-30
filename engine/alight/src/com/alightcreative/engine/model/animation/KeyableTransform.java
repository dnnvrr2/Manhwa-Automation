package com.alightcreative.engine.model.animation;

import java.util.Arrays;

/**
 * Clean-room representation of {@code <transform>} track properties,
 * matching {@code TransformKt.keyableTransformFromXml} from Alight Motion bytecode.
 */
public class KeyableTransform {

    private boolean lockAspectRatio = true;
    private float orientation = 0.0f;
    private float size = 1.0f;

    private Keyable<float[]> location = new Keyable<>(new float[]{0.0f, 0.0f, 0.0f});
    private Keyable<float[]> pivot = new Keyable<>(new float[]{0.0f, 0.0f});
    private Keyable<float[]> scale = new Keyable<>(new float[]{1.0f, 1.0f});
    private Keyable<Float> rotation = new Keyable<>(0.0f);
    private Keyable<Float> opacity = new Keyable<>(1.0f);
    private Keyable<float[]> skew = new Keyable<>(new float[]{0.0f, 0.0f});

    public KeyableTransform() {}

    public KeyableTransform(Keyable<float[]> location, Keyable<float[]> pivot,
                            Keyable<float[]> scale, Keyable<Float> rotation,
                            float orientation, float size, Keyable<Float> opacity,
                            Keyable<float[]> skew, boolean lockAspectRatio) {
        if (location != null) this.location = location;
        if (pivot != null) this.pivot = pivot;
        if (scale != null) this.scale = scale;
        if (rotation != null) this.rotation = rotation;
        this.orientation = orientation;
        this.size = size;
        if (opacity != null) this.opacity = opacity;
        if (skew != null) this.skew = skew;
        this.lockAspectRatio = lockAspectRatio;
    }

    public boolean isLockAspectRatio() {
        return lockAspectRatio;
    }

    public void setLockAspectRatio(boolean lockAspectRatio) {
        this.lockAspectRatio = lockAspectRatio;
    }

    public float getOrientation() {
        return orientation;
    }

    public void setOrientation(float orientation) {
        this.orientation = orientation;
    }

    public float getSize() {
        return size;
    }

    public void setSize(float size) {
        this.size = size;
    }

    public Keyable<float[]> getLocation() {
        return location;
    }

    public void setLocation(Keyable<float[]> location) {
        this.location = location;
    }

    public Keyable<float[]> getPivot() {
        return pivot;
    }

    public void setPivot(Keyable<float[]> pivot) {
        this.pivot = pivot;
    }

    public Keyable<float[]> getScale() {
        return scale;
    }

    public void setScale(Keyable<float[]> scale) {
        this.scale = scale;
    }

    public Keyable<Float> getRotation() {
        return rotation;
    }

    public void setRotation(Keyable<Float> rotation) {
        this.rotation = rotation;
    }

    public Keyable<Float> getOpacity() {
        return opacity;
    }

    public void setOpacity(Keyable<Float> opacity) {
        this.opacity = opacity;
    }

    public Keyable<float[]> getSkew() {
        return skew;
    }

    public void setSkew(Keyable<float[]> skew) {
        this.skew = skew;
    }

    public boolean hasKeyframes() {
        return location.isKeyed() || pivot.isKeyed() || scale.isKeyed()
                || rotation.isKeyed() || opacity.isKeyed() || skew.isKeyed();
    }
}
