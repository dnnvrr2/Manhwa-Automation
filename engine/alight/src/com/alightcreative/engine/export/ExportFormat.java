package com.alightcreative.engine.export;

/**
 * Clean-room representation of supported Alight Motion export formats,
 * reconstructed from {@code com.alightcreative.app.motion.export.ExportFormat}.
 */
public enum ExportFormat {

    VIDEO_MPEG4("mp4", "video/avc", "audio/mp4a-latm", true, true, "MPEG-4 Video (.mp4)"),
    VIDEO_3GPP("3gp", "video/3gpp", "audio/amr-nb", true, true, "3GPP Mobile Video (.3gp)"),
    VIDEO_WEBM("webm", "video/x-vnd.on2.vp8", "audio/vorbis", true, true, "WebM Video (.webm)"),
    GIF("gif", "image/gif", null, true, false, "Animated GIF (.gif)"),
    PNG_ZIP("zip", "image/png", null, true, false, "PNG Image Sequence in ZIP (.zip)"),
    JPEG_ZIP("zip", "image/jpeg", null, true, false, "JPEG Image Sequence in ZIP (.zip)");

    private final String extension;
    private final String videoMime;
    private final String audioMime;
    private final boolean hasVideo;
    private final boolean hasAudio;
    private final String description;

    ExportFormat(String extension, String videoMime, String audioMime,
                 boolean hasVideo, boolean hasAudio, String description) {
        this.extension = extension;
        this.videoMime = videoMime;
        this.audioMime = audioMime;
        this.hasVideo = hasVideo;
        this.hasAudio = hasAudio;
        this.description = description;
    }

    public String getExtension() {
        return extension;
    }

    public String getVideoMime() {
        return videoMime;
    }

    public String getAudioMime() {
        return audioMime;
    }

    public boolean hasVideo() {
        return hasVideo;
    }

    public boolean hasAudio() {
        return hasAudio;
    }

    public String getDescription() {
        return description;
    }
}
