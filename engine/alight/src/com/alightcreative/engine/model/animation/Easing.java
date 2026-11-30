package com.alightcreative.engine.model.animation;

import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Clean-room implementation of Alight Motion Easing functions.
 * Governs keyframe interpolation curves (<kf e="...">).
 */
public abstract class Easing {

    public abstract float evaluate(float t);
    public abstract String toXmlString();

    public String toXmlValue() {
        return toXmlString();
    }

    public boolean isLinear() {
        return this instanceof LinearEasing;
    }

    public static final Easing LINEAR = new LinearEasing();

    public static class LinearEasing extends Easing {
        @Override
        public float evaluate(float t) {
            return t;
        }

        @Override
        public String toXmlString() {
            return "linear";
        }
    }

    public static class CubicBezierEasing extends Easing {
        private final float x1, y1, x2, y2;

        public CubicBezierEasing(float x1, float y1, float x2, float y2) {
            this.x1 = x1;
            this.y1 = y1;
            this.x2 = x2;
            this.y2 = y2;
        }

        public float getX1() { return x1; }
        public float getY1() { return y1; }
        public float getX2() { return x2; }
        public float getY2() { return y2; }

        @Override
        public float evaluate(float t) {
            if (t <= 0f) return 0f;
            if (t >= 1f) return 1f;

            // Newton-Raphson to solve for parameter u where B_x(u) == t
            float u = t;
            for (int i = 0; i < 8; i++) {
                float currentX = sampleCurveX(u) - t;
                if (Math.abs(currentX) < 1e-5f) break;
                float dX = sampleCurveDerivativeX(u);
                if (Math.abs(dX) < 1e-5f) break;
                u -= currentX / dX;
            }
            return sampleCurveY(u);
        }

        private float sampleCurveX(float u) {
            float inv = 1f - u;
            return 3f * inv * inv * u * x1 + 3f * inv * u * u * x2 + u * u * u;
        }

        private float sampleCurveY(float u) {
            float inv = 1f - u;
            return 3f * inv * inv * u * y1 + 3f * inv * u * u * y2 + u * u * u;
        }

        private float sampleCurveDerivativeX(float u) {
            float inv = 1f - u;
            return 3f * inv * inv * x1 + 6f * inv * u * (x2 - x1) + 3f * u * u * (1f - x2);
        }

        @Override
        public String toXmlString() {
            return String.format("cubicBezier(%.4f,%.4f,%.4f,%.4f)", x1, y1, x2, y2);
        }
    }

    public static class BounceEasing extends Easing {
        private final int bounces;
        private final float bounciness;

        public BounceEasing(int bounces, float bounciness) {
            this.bounces = Math.max(1, bounces);
            this.bounciness = bounciness;
        }

        @Override
        public float evaluate(float t) {
            if (t >= 1f) return 1f;
            return (float) (Math.abs(Math.sin(t * Math.PI * bounces)) * Math.pow(t, bounciness));
        }

        @Override
        public String toXmlString() {
            return String.format("bounce(%d,%.4f)", bounces, bounciness);
        }
    }

    public static class StepEasing extends Easing {
        private final int steps;

        public StepEasing(int steps) {
            this.steps = Math.max(1, steps);
        }

        @Override
        public float evaluate(float t) {
            return (float) Math.floor(t * steps) / steps;
        }

        @Override
        public String toXmlString() {
            return String.format("step(%d)", steps);
        }
    }

    public static class CyclicEasing extends Easing {
        private final float stepLength;
        private final float sharpness;
        private final float skew;
        private final float decay;

        public CyclicEasing(float stepLength, float sharpness, float skew, float decay) {
            this.stepLength = stepLength;
            this.sharpness = sharpness;
            this.skew = skew;
            this.decay = decay;
        }

        public float getStepLength() { return stepLength; }
        public float getSharpness() { return sharpness; }
        public float getSkew() { return skew; }
        public float getDecay() { return decay; }

        @Override
        public float evaluate(float t) {
            float decayFactor = (float) Math.exp(-decay * t);
            return (float) (Math.sin(2.0 * Math.PI * (t / Math.max(0.0001f, stepLength)) + skew) * decayFactor);
        }

        @Override
        public String toXmlString() {
            return String.format("cyclic %.4f %.4f %.4f %.4f", stepLength, sharpness, skew, decay);
        }
    }

    public static class ElasticEasing extends Easing {
        @Override
        public float evaluate(float t) {
            if (t <= 0f) return 0f;
            if (t >= 1f) return 1f;
            return (float) (-Math.pow(2, 10 * (t - 1)) * Math.sin((t - 1.1f) * 5 * Math.PI));
        }

        @Override
        public String toXmlString() {
            return "elastic";
        }
    }

    public static final Easing ELASTIC = new ElasticEasing();

    private static final Pattern CUBIC_PAREN_PATTERN = Pattern.compile(
            "cubicBezier\\s*\\(\\s*([-\\d.]+)\\s*,\\s*([-\\d.]+)\\s*,\\s*([-\\d.]+)\\s*,\\s*([-\\d.]+)\\s*\\)");
    private static final Pattern CUBIC_SPACE_PATTERN = Pattern.compile(
            "cubicBezier\\s+([-\\d.]+)\\s+([-\\d.]+)\\s+([-\\d.]+)\\s+([-\\d.]+)");
    private static final Pattern BOUNCE_PAREN_PATTERN = Pattern.compile(
            "bounce\\s*\\(\\s*([-\\d.]+)\\s*,\\s*([-\\d.]+)\\s*\\)");
    private static final Pattern BOUNCE_SPACE_PATTERN = Pattern.compile(
            "bounce\\s+([-\\d.]+)\\s+([-\\d.]+)");
    private static final Pattern CYCLIC_SPACE_PATTERN = Pattern.compile(
            "cyclic\\s+([-\\d.]+)\\s+([-\\d.]+)\\s+([-\\d.]+)\\s+([-\\d.]+)");
    private static final Pattern STEP_PATTERN = Pattern.compile(
            "step(?:\\s*\\(\\s*(\\d+)\\s*\\)|\\s+(\\d+))?");

    public static Easing parse(String s) {
        if (s == null || s.trim().isEmpty() || "linear".equalsIgnoreCase(s.trim())) {
            return LINEAR;
        }
        s = s.trim();

        if ("elastic".equalsIgnoreCase(s) || "elasticStep".equalsIgnoreCase(s)) {
            return ELASTIC;
        }

        Matcher mCubicSpace = CUBIC_SPACE_PATTERN.matcher(s);
        if (mCubicSpace.matches()) {
            return new CubicBezierEasing(
                    Float.parseFloat(mCubicSpace.group(1)),
                    Float.parseFloat(mCubicSpace.group(2)),
                    Float.parseFloat(mCubicSpace.group(3)),
                    Float.parseFloat(mCubicSpace.group(4))
            );
        }

        Matcher mCubic = CUBIC_PAREN_PATTERN.matcher(s);
        if (mCubic.matches()) {
            return new CubicBezierEasing(
                    Float.parseFloat(mCubic.group(1)),
                    Float.parseFloat(mCubic.group(2)),
                    Float.parseFloat(mCubic.group(3)),
                    Float.parseFloat(mCubic.group(4))
            );
        }

        Matcher mBounceSpace = BOUNCE_SPACE_PATTERN.matcher(s);
        if (mBounceSpace.matches()) {
            return new BounceEasing(
                    (int) Float.parseFloat(mBounceSpace.group(1)),
                    Float.parseFloat(mBounceSpace.group(2))
            );
        }

        Matcher mBounce = BOUNCE_PAREN_PATTERN.matcher(s);
        if (mBounce.matches()) {
            return new BounceEasing(
                    (int) Float.parseFloat(mBounce.group(1)),
                    Float.parseFloat(mBounce.group(2))
            );
        }

        Matcher mCyclic = CYCLIC_SPACE_PATTERN.matcher(s);
        if (mCyclic.matches()) {
            return new CyclicEasing(
                    Float.parseFloat(mCyclic.group(1)),
                    Float.parseFloat(mCyclic.group(2)),
                    Float.parseFloat(mCyclic.group(3)),
                    Float.parseFloat(mCyclic.group(4))
            );
        }

        Matcher mStep = STEP_PATTERN.matcher(s);
        if (mStep.matches()) {
            String stepVal = mStep.group(1) != null ? mStep.group(1) : mStep.group(2);
            int count = stepVal != null ? Integer.parseInt(stepVal) : 1;
            return new StepEasing(count);
        }

        return LINEAR;
    }

    public static Easing fromXmlValue(String s) {
        return parse(s);
    }
}
