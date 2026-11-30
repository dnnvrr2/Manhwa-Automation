package com.alightcreative.engine.export;

import com.alightcreative.engine.model.elements.AudioElement;

import java.util.Objects;

/**
 * Clean-room timeline-to-sample mapper and gain automation engine for audio elements,
 * reconstructed from {@code AudioElementKt} and {@code AudioElementTypeImpl}.
 */
public class AudioTimelineMapper {

    private final AudioElement audioElement;
    private final int sampleRate; // e.g. 44100 or 48000 Hz

    public AudioTimelineMapper(AudioElement audioElement) {
        this(audioElement, 44100);
    }

    public AudioTimelineMapper(AudioElement audioElement, int sampleRate) {
        this.audioElement = Objects.requireNonNull(audioElement, "audioElement cannot be null");
        this.sampleRate = Math.max(8000, sampleRate);
    }

    public AudioElement getAudioElement() {
        return audioElement;
    }

    public int getSampleRate() {
        return sampleRate;
    }

    /**
     * Effective duration of the audio clip on the scene timeline in milliseconds.
     */
    public int getTimelineDurationMs() {
        return Math.max(0, audioElement.getEndTime() - audioElement.getStartTime());
    }

    /**
     * Effective duration of the extracted media slice in source media milliseconds.
     */
    public int getSourceSliceDurationMs() {
        int out = audioElement.getOutTime() == Integer.MAX_VALUE ? audioElement.getEndTime() : audioElement.getOutTime();
        return Math.max(0, out - audioElement.getInTime());
    }

    /**
     * Checks if the audio element is actively playing at the given timeline scene timestamp.
     */
    public boolean isActiveAtTimelineMs(int timelineMs) {
        if (audioElement.isHidden()) return false;
        return timelineMs >= audioElement.getStartTime() && timelineMs <= audioElement.getEndTime();
    }

    /**
     * Maps a timeline scene timestamp in milliseconds to the source media playback timestamp in milliseconds.
     */
    public float mapTimelineMsToMediaMs(int timelineMs) {
        if (!isActiveAtTimelineMs(timelineMs)) return -1f;
        int elapsedTimeline = timelineMs - audioElement.getStartTime();
        float speed = audioElement.getSpeed();
        return audioElement.getInTime() + (elapsedTimeline * speed);
    }

    /**
     * Maps a timeline scene timestamp to a source audio sample frame index.
     */
    public long mapTimelineMsToSampleIndex(int timelineMs) {
        float mediaMs = mapTimelineMsToMediaMs(timelineMs);
        if (mediaMs < 0f) return -1L;
        return Math.round(mediaMs * (sampleRate / 1000.0));
    }

    /**
     * Evaluates keyframed volume/gain multiplier at a given timeline timestamp.
     * Normalized time {@code t} in [0.0, 1.0] across the clip duration.
     */
    public float evaluateGainAtTimelineMs(int timelineMs) {
        if (!isActiveAtTimelineMs(timelineMs)) return 0f;
        int duration = getTimelineDurationMs();
        if (duration <= 0) return audioElement.getGain().getValue();

        float normalizedT = (float) (timelineMs - audioElement.getStartTime()) / (float) duration;
        normalizedT = Math.max(0f, Math.min(1f, normalizedT));

        if (!audioElement.getGain().isKeyed()) {
            return audioElement.getGain().getValue();
        }

        return audioElement.getGain().sample(normalizedT, com.alightcreative.engine.model.animation.Keyable.FLOAT_INTERPOLATOR);
    }
}
