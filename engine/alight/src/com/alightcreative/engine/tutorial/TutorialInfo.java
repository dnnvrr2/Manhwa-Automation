package com.alightcreative.engine.tutorial;

import java.util.Objects;

/**
 * Clean-room model representing an instructional video tutorial card.
 * Recovered from {@code com.alightcreative.app.motion.tutorial.entities.TutorialInfo}.
 */
public class TutorialInfo {

    private final String title;
    private final String desc;
    private final String image;
    private final String youtube;
    private final String category;

    public TutorialInfo(String title, String desc, String image, String youtube, String category) {
        this.title = Objects.requireNonNull(title, "title cannot be null");
        this.desc = desc != null ? desc : "";
        this.image = image != null ? image : "";
        this.youtube = youtube != null ? youtube : "";
        this.category = category != null ? category : "General";
    }

    public String getTitle() {
        return title;
    }

    public String getDesc() {
        return desc;
    }

    public String getImage() {
        return image;
    }

    public String getYoutube() {
        return youtube;
    }

    public String getCategory() {
        return category;
    }

    /**
     * Resolves the full YouTube player URL given either an ID or a direct link.
     */
    public String getYouTubeWatchUrl() {
        if (youtube.isEmpty()) return "";
        if (youtube.startsWith("http://") || youtube.startsWith("https://")) {
            return youtube;
        }
        return "https://www.youtube.com/watch?v=" + youtube;
    }

    @Override
    public boolean equals(Object o) {
        if (this == o) return true;
        if (o == null || getClass() != o.getClass()) return false;
        TutorialInfo that = (TutorialInfo) o;
        return Objects.equals(title, that.title) &&
                Objects.equals(desc, that.desc) &&
                Objects.equals(image, that.image) &&
                Objects.equals(youtube, that.youtube) &&
                Objects.equals(category, that.category);
    }

    @Override
    public int hashCode() {
        return Objects.hash(title, desc, image, youtube, category);
    }
}
