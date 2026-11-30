package com.alightcreative.engine.model.animation;

/**
 * Clean-room implementation of Alight Motion's frame/time conversion helpers.
 *
 * <p>All formulas are recovered verbatim from static bytecode analysis of the verified APK
 * (SHA-256 {@code 08b4d459e2d2ae7883bc4bf49a30ab86613d8f7aa226e585a64f37275eb5bcc1}).
 * Source references: {@code TimeKt} and {@code SceneElementKt} / {@code KeyableKt} in
 * {@code classes2.dex}.
 *
 * <p>Units: {@code F} is frames-per-hundred-seconds (fphs), {@code n} is frame index (0-based),
 * {@code t} is scene time in milliseconds, {@code s}/{@code e} are element start/end times
 * in milliseconds, and {@code u} is normalized local time [0, 1].
 */
public final class FrameTimingHelper {

    private FrameTimingHelper() {}

    // -----------------------------------------------------------------------
    // TimeKt.timeFromFrameNumber  (milliseconds, frame-center convention)
    // Formula: trunc((100000 * n + 50000) / max(1, F))
    // At 30 fps (F=3000): n=0 -> 16 ms, n=13 -> 450 ms
    // -----------------------------------------------------------------------

    /**
     * Returns the frame-center scene time in milliseconds for frame index {@code n}
     * at {@code fphs} frames per hundred seconds.
     *
     * <p>Mirrors {@code TimeKt.timeFromFrameNumber(n, fphs)}.
     */
    public static int timeFromFrameNumber(int n, int fphs) {
        int divisor = Math.max(1, fphs);
        return (int) ((100_000L * n + 50_000L) / divisor);
    }

    // -----------------------------------------------------------------------
    // TimeKt.nanosFromFrameNumber  (nanoseconds, same frame-center convention)
    // Formula: trunc((100000000000 * n + 50000000000) / max(1, F))
    // -----------------------------------------------------------------------

    /**
     * Returns the frame-center presentation timestamp in nanoseconds for frame index {@code n}
     * at {@code fphs} frames per hundred seconds.
     *
     * <p>Mirrors {@code TimeKt.nanosFromFrameNumber(n, fphs)}.
     */
    public static long nanosFromFrameNumber(int n, int fphs) {
        int divisor = Math.max(1, fphs);
        return (100_000_000_000L * n + 50_000_000_000L) / divisor;
    }

    // -----------------------------------------------------------------------
    // TimeKt.frameNumberFromTime  (frame bin from milliseconds)
    // Formula: trunc(t * F / 100000)   — no half-frame addition
    // -----------------------------------------------------------------------

    /**
     * Returns the frame bin index that contains scene time {@code timeMs} in milliseconds.
     *
     * <p>Mirrors {@code TimeKt.frameNumberFromTime(timeMs, fphs)}.
     */
    public static int frameNumberFromTime(int timeMs, int fphs) {
        int divisor = Math.max(1, fphs);
        return (int) ((long) timeMs * divisor / 100_000L);
    }

    // -----------------------------------------------------------------------
    // TimeKt.frameNumberFromPTSTime  (frame bin from nanoseconds)
    // Same bin-mapping rule at nanosecond scale.
    // -----------------------------------------------------------------------

    /**
     * Returns the frame bin index that contains the presentation timestamp {@code ptsNanos}
     * in nanoseconds.
     *
     * <p>Mirrors {@code TimeKt.frameNumberFromPTSTime(ptsNanos, fphs)}.
     */
    public static int frameNumberFromPTSTime(long ptsNanos, int fphs) {
        int divisor = Math.max(1, fphs);
        return (int) (ptsNanos * divisor / 100_000_000_000L);
    }

    // -----------------------------------------------------------------------
    // SceneElementKt.fractionalTime  (normalized local time)
    // Formula: float(t - s) / float(e - s)
    // IMPORTANT: bytecode uses int-to-float + div-float; NOT integer division.
    // -----------------------------------------------------------------------

    /**
     * Returns the normalized local time {@code u} for scene time {@code sceneTimeMs}
     * within an element spanning [{@code startTimeMs}, {@code endTimeMs}].
     *
     * <p>No clamp or zero-duration guard is present in the original bytecode. Callers
     * must handle {@code endTimeMs == startTimeMs} (returns NaN / Infinity from the
     * original implementation) if needed.
     *
     * <p>Mirrors {@code SceneElementKt.fractionalTime(t, s, e)}.
     */
    public static float fractionalTime(int sceneTimeMs, int startTimeMs, int endTimeMs) {
        return (float) (sceneTimeMs - startTimeMs) / (float) (endTimeMs - startTimeMs);
    }

    // -----------------------------------------------------------------------
    // SceneElementKt.sceneTime  (reverse: local time u -> scene time ms)
    // Formula: trunc(float(e - s) * u + s)
    // -----------------------------------------------------------------------

    /**
     * Returns the scene time in milliseconds for normalized local time {@code u} within
     * [{@code startTimeMs}, {@code endTimeMs}].
     *
     * <p>Mirrors {@code SceneElementKt.sceneTime(u, s, e)}.
     */
    public static int sceneTime(float u, int startTimeMs, int endTimeMs) {
        return (int) ((float) (endTimeMs - startTimeMs) * u + startTimeMs);
    }

    // -----------------------------------------------------------------------
    // SceneElementKt.sceneTimeSeconds  (scene time in seconds, same path)
    // Formula: (float(e - s) * u + s) / 1000.0
    // -----------------------------------------------------------------------

    /**
     * Returns the scene time in seconds for normalized local time {@code u}.
     *
     * <p>Mirrors {@code SceneElementKt.sceneTimeSeconds(u, s, e)}.
     */
    public static double sceneTimeSeconds(float u, int startTimeMs, int endTimeMs) {
        return ((float) (endTimeMs - startTimeMs) * u + startTimeMs) / 1000.0;
    }

    // -----------------------------------------------------------------------
    // KeyableKt.sceneTimeFromLocalTime  (double-precision variant)
    // Formula: trunc(double(s) + double(e - s) * double(u))
    // NOTE: uses double intermediates; do not silently replace with float version.
    // -----------------------------------------------------------------------

    /**
     * Double-precision scene-time-from-local-time conversion used on the keyable
     * sampling path.
     *
     * <p>Mirrors {@code KeyableKt.sceneTimeFromLocalTime(u, s, e)}.
     */
    public static int sceneTimeFromLocalTime(double u, int startTimeMs, int endTimeMs) {
        return (int) ((double) startTimeMs + (double) (endTimeMs - startTimeMs) * u);
    }

    // -----------------------------------------------------------------------
    // Composite: frame-center local time for a given frame index and element span.
    // Preview/math helper; export uses frame-start timing in ExportTransformSampler.
    // -----------------------------------------------------------------------

    /**
     * Returns the normalized local time {@code u} at the center of frame {@code frameIndex}
     * for an element spanning [{@code startTimeMs}, {@code endTimeMs}] in a scene at
     * {@code fphs} frames per hundred seconds.
     *
     * <p>Uses {@link #timeFromFrameNumber} then {@link #fractionalTime}.
     */
    public static float frameCenterLocalTime(int frameIndex, int fphs,
                                             int startTimeMs, int endTimeMs) {
        int t = timeFromFrameNumber(frameIndex, fphs);
        return fractionalTime(t, startTimeMs, endTimeMs);
    }

    /**
     * Convenience: scene-time milliseconds at the center of frame {@code frameIndex}
     * at {@code fphs} frames-per-hundred-seconds.
     *
     * <p>This is the time value passed to compositor sampling at a given rendered frame.
     */
    public static int frameCenterTimeMs(int frameIndex, int fphs) {
        return timeFromFrameNumber(frameIndex, fphs);
    }
}
