package com.alightcreative.engine.export;

import java.util.Objects;

/**
 * Clean-room representation of export parameters,
 * matching {@code com.alightcreative.app.motion.export.ExportParams} bytecode contract.
 */
public class ExportParams {

    private ExportFormat format = ExportFormat.VIDEO_MPEG4;
    private int width = 1280;
    private int height = 720;
    private int fphs = 3000; // Frames per hundred seconds (e.g. 3000 = 30.0 fps, 6000 = 60.0 fps)
    private int startFrame = 0;
    private int endFrame = 600;
    private int videoBitrate = 8_000_000; // 8 Mbps
    private int audioBitrate = 192_000;   // 192 kbps
    private float idrInterval = 1.0f;     // Keyframe interval in seconds
    private int audioChannelCount = 2;    // Stereo
    private int audioSampleRate = 44100;  // 44.1 kHz
    private int imageQuality = 90;        // 1-100
    private boolean opaque = true;        // Flatten alpha
    private boolean watermarked = false;  // Entitlement status

    public ExportParams() {}

    public ExportParams(ExportFormat format, int width, int height, float fps, int totalFrames) {
        this.format = Objects.requireNonNull(format, "format cannot be null");
        this.width = width;
        this.height = height;
        setFps(fps);
        this.startFrame = 0;
        this.endFrame = Math.max(0, totalFrames - 1);
    }

    public float getFps() {
        return fphs / 100.0f;
    }

    public void setFps(float fps) {
        this.fphs = Math.round(fps * 100.0f);
    }

    public int getFphs() {
        return fphs;
    }

    public void setFphs(int fphs) {
        this.fphs = fphs;
    }

    public int getFrameCount() {
        return Math.max(0, endFrame - startFrame + 1);
    }

    public float getDurationSeconds() {
        float fps = getFps();
        return fps > 0 ? getFrameCount() / fps : 0f;
    }

    /**
     * Calculates presentation timestamp (PTS) in nanoseconds for a given frame index,
     * recovered from {@code SceneRenderingKt}: {@code pts = frameIndex * (1000000000L * 100 / fphs)}.
     */
    public long calculatePtsNs(long frameIndex) {
        if (fphs <= 0) return 0L;
        return frameIndex * 100_000_000_000L / fphs;
    }

    public ExportFormat getFormat() {
        return format;
    }

    public void setFormat(ExportFormat format) {
        this.format = Objects.requireNonNull(format, "format cannot be null");
    }

    public int getWidth() {
        return width;
    }

    public void setWidth(int width) {
        this.width = width;
    }

    public int getHeight() {
        return height;
    }

    public void setHeight(int height) {
        this.height = height;
    }

    public int getStartFrame() {
        return startFrame;
    }

    public void setStartFrame(int startFrame) {
        this.startFrame = startFrame;
    }

    public int getEndFrame() {
        return endFrame;
    }

    public void setEndFrame(int endFrame) {
        this.endFrame = endFrame;
    }

    public int getVideoBitrate() {
        return videoBitrate;
    }

    public void setVideoBitrate(int videoBitrate) {
        this.videoBitrate = videoBitrate;
    }

    public int getAudioBitrate() {
        return audioBitrate;
    }

    public void setAudioBitrate(int audioBitrate) {
        this.audioBitrate = audioBitrate;
    }

    public float getIdrInterval() {
        return idrInterval;
    }

    public void setIdrInterval(float idrInterval) {
        this.idrInterval = idrInterval;
    }

    public int getAudioChannelCount() {
        return audioChannelCount;
    }

    public void setAudioChannelCount(int audioChannelCount) {
        this.audioChannelCount = audioChannelCount;
    }

    public int getAudioSampleRate() {
        return audioSampleRate;
    }

    public void setAudioSampleRate(int audioSampleRate) {
        this.audioSampleRate = audioSampleRate;
    }

    public int getImageQuality() {
        return imageQuality;
    }

    public void setImageQuality(int imageQuality) {
        this.imageQuality = imageQuality;
    }

    public boolean isOpaque() {
        return opaque;
    }

    public void setOpaque(boolean opaque) {
        this.opaque = opaque;
    }

    public boolean isWatermarked() {
        return watermarked;
    }

    public void setWatermarked(boolean watermarked) {
        this.watermarked = watermarked;
    }
}
