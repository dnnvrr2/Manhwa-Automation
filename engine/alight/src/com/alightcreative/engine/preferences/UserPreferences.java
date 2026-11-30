package com.alightcreative.engine.preferences;

import java.util.Objects;

/**
 * Clean-room model representing Alight Motion user preferences stored in preferences.xml (Lok/N).
 */
public class UserPreferences {

    public enum PreviewQuality {
        LOW,
        MEDIUM,
        HIGH
    }

    public enum CodecPreference {
        DEFAULT,
        H264,
        H265
    }

    private PreviewQuality previewQuality = PreviewQuality.HIGH;
    private CodecPreference codecPreference = CodecPreference.DEFAULT;
    private boolean enableAudioScrubbing = true;
    private boolean enableGridSnapping = true;
    private boolean onboardingCompleted = false;
    private String theme = "SYSTEM";
    private String language = "system";

    public UserPreferences() {}

    public PreviewQuality getPreviewQuality() {
        return previewQuality;
    }

    public void setPreviewQuality(PreviewQuality previewQuality) {
        if (previewQuality != null) {
            this.previewQuality = previewQuality;
        }
    }

    public CodecPreference getCodecPreference() {
        return codecPreference;
    }

    public void setCodecPreference(CodecPreference codecPreference) {
        if (codecPreference != null) {
            this.codecPreference = codecPreference;
        }
    }

    public boolean isEnableAudioScrubbing() {
        return enableAudioScrubbing;
    }

    public void setEnableAudioScrubbing(boolean enableAudioScrubbing) {
        this.enableAudioScrubbing = enableAudioScrubbing;
    }

    public boolean isEnableGridSnapping() {
        return enableGridSnapping;
    }

    public void setEnableGridSnapping(boolean enableGridSnapping) {
        this.enableGridSnapping = enableGridSnapping;
    }

    public boolean isOnboardingCompleted() {
        return onboardingCompleted;
    }

    public void setOnboardingCompleted(boolean onboardingCompleted) {
        this.onboardingCompleted = onboardingCompleted;
    }

    public String getTheme() {
        return theme;
    }

    public void setTheme(String theme) {
        this.theme = theme != null ? theme : "SYSTEM";
    }

    public String getLanguage() {
        return language;
    }

    public void setLanguage(String language) {
        this.language = language != null ? language : "system";
    }

    @Override
    public boolean equals(Object o) {
        if (this == o) return true;
        if (o == null || getClass() != o.getClass()) return false;
        UserPreferences that = (UserPreferences) o;
        return enableAudioScrubbing == that.enableAudioScrubbing &&
                enableGridSnapping == that.enableGridSnapping &&
                onboardingCompleted == that.onboardingCompleted &&
                previewQuality == that.previewQuality &&
                codecPreference == that.codecPreference &&
                Objects.equals(theme, that.theme) &&
                Objects.equals(language, that.language);
    }

    @Override
    public int hashCode() {
        return Objects.hash(previewQuality, codecPreference, enableAudioScrubbing, enableGridSnapping, onboardingCompleted, theme, language);
    }
}
