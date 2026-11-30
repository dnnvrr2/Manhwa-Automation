package com.alightcreative.engine.tutorial;

import com.alightcreative.engine.cloud.CloudLinkResolver;

import java.util.Objects;

/**
 * Clean-room model representing a downloadable sample project card.
 * Recovered from {@code com.alightcreative.app.motion.tutorial.entities.SampleProjectInfo}.
 */
public class SampleProjectInfo {

    private final String title;
    private final String desc;
    private final String image;
    private final String projectLink;

    public SampleProjectInfo(String title, String desc, String image, String projectLink) {
        this.title = Objects.requireNonNull(title, "title cannot be null");
        this.desc = desc != null ? desc : "";
        this.image = image != null ? image : "";
        this.projectLink = projectLink != null ? projectLink : "";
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

    public String getProjectLink() {
        return projectLink;
    }

    /**
     * Extracts the sample project identifier from the projectLink using CloudLinkResolver.
     */
    public String extractSampleId() {
        if (projectLink.isEmpty()) return "";
        try {
            CloudLinkResolver.ParsedLink parsed = CloudLinkResolver.parseAndValidate(projectLink);
            return parsed.getId();
        } catch (Exception ignored) {
            return "";
        }
    }

    @Override
    public boolean equals(Object o) {
        if (this == o) return true;
        if (o == null || getClass() != o.getClass()) return false;
        SampleProjectInfo that = (SampleProjectInfo) o;
        return Objects.equals(title, that.title) &&
                Objects.equals(desc, that.desc) &&
                Objects.equals(image, that.image) &&
                Objects.equals(projectLink, that.projectLink);
    }

    @Override
    public int hashCode() {
        return Objects.hash(title, desc, image, projectLink);
    }
}
