package com.alightcreative.engine.model.animation;

/**
 * Clean-room bridge that samples a {@link KeyableTransform} at a given rendered frame.
 *
 * <p>Connects {@link FrameTimingHelper#timeFromFrameNumber} to {@link Keyable#sample}
 * using the exact fractionalTime formula recovered from {@code SceneElementKt} bytecode.
 * This API samples frame centers for preview/math callers. Video export uses
 * {@link ExportTransformSampler}, whose frame-start and endpoint rules differ.
 */
public final class TransformSampler {

    private TransformSampler() {}

    /**
     * Samples a transform's {@code location} (x, y, z) at frame {@code frameIndex}.
     *
     * @param transform   the element's keyable transform
     * @param frameIndex  0-based rendered frame index
     * @param fphs        frames per hundred seconds (e.g. 3000 for 30 fps)
     * @param startTimeMs element start time in milliseconds
     * @param endTimeMs   element end time in milliseconds
     * @return sampled [x, y, z] float array; constant value if not animated
     */
    public static float[] sampleLocation(KeyableTransform transform,
                                         int frameIndex, int fphs,
                                         int startTimeMs, int endTimeMs) {
        float u = FrameTimingHelper.frameCenterLocalTime(frameIndex, fphs, startTimeMs, endTimeMs);
        return transform.getLocation().sample(u, Keyable.VEC3_INTERPOLATOR);
    }

    /**
     * Samples a transform's {@code rotation} (degrees) at frame {@code frameIndex}.
     */
    public static float sampleRotation(KeyableTransform transform,
                                       int frameIndex, int fphs,
                                       int startTimeMs, int endTimeMs) {
        float u = FrameTimingHelper.frameCenterLocalTime(frameIndex, fphs, startTimeMs, endTimeMs);
        return transform.getRotation().sample(u, Keyable.FLOAT_INTERPOLATOR);
    }

    /**
     * Samples a transform's {@code opacity} [0,1] at frame {@code frameIndex}.
     */
    public static float sampleOpacity(KeyableTransform transform,
                                      int frameIndex, int fphs,
                                      int startTimeMs, int endTimeMs) {
        float u = FrameTimingHelper.frameCenterLocalTime(frameIndex, fphs, startTimeMs, endTimeMs);
        return transform.getOpacity().sample(u, Keyable.FLOAT_INTERPOLATOR);
    }

    /**
     * Samples a transform's {@code scale} (sx, sy) at frame {@code frameIndex}.
     */
    public static float[] sampleScale(KeyableTransform transform,
                                      int frameIndex, int fphs,
                                      int startTimeMs, int endTimeMs) {
        float u = FrameTimingHelper.frameCenterLocalTime(frameIndex, fphs, startTimeMs, endTimeMs);
        return transform.getScale().sample(u, Keyable.VEC2_INTERPOLATOR);
    }

    /**
     * Samples a transform's {@code skew} (skewX, skewY) at frame {@code frameIndex}.
     */
    public static float[] sampleSkew(KeyableTransform transform,
                                     int frameIndex, int fphs,
                                     int startTimeMs, int endTimeMs) {
        float u = FrameTimingHelper.frameCenterLocalTime(frameIndex, fphs, startTimeMs, endTimeMs);
        return transform.getSkew().sample(u, Keyable.VEC2_INTERPOLATOR);
    }

    // -----------------------------------------------------------------------
    // Convenience: scene-time in milliseconds at a rendered frame center
    // (no element span needed — useful for compositor scheduling)
    // -----------------------------------------------------------------------

    /**
     * Returns the scene-time millisecond value at the center of frame {@code frameIndex}.
     *
     * <p>Equivalent to {@link FrameTimingHelper#timeFromFrameNumber(int, int)}.
     */
    public static int frameCenterMs(int frameIndex, int fphs) {
        return FrameTimingHelper.timeFromFrameNumber(frameIndex, fphs);
    }
}
