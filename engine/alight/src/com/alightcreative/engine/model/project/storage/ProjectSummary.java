package com.alightcreative.engine.model.project.storage;

import java.util.Objects;
import java.util.UUID;

/**
 * Clean-room summary model representing cached or inventoried project metadata,
 * reconstructed from {@code project.xfY.db} and {@code project.xfY.pM1}.
 */
public class ProjectSummary {

    public enum SourceType {
        PRIMARY,    // <UUID>.xml
        BACKUP,     // <UUID>.xmlbak
        TEMP,       // <UUID>.xmltmp
        SECONDARY_BACKUP, // <UUID>.xml.bak
        ERROR
    }

    private final UUID id;
    private final String title;
    private final int width;
    private final int height;
    private final int fps;
    private final int totalTime;
    private final long modifiedTime;
    private final long fileSize;
    private final SourceType sourceType;

    public ProjectSummary(UUID id, String title, int width, int height, int fps,
                          int totalTime, long modifiedTime, long fileSize, SourceType sourceType) {
        this.id = Objects.requireNonNull(id, "id cannot be null");
        this.title = title != null ? title : "";
        this.width = width;
        this.height = height;
        this.fps = fps;
        this.totalTime = totalTime;
        this.modifiedTime = modifiedTime;
        this.fileSize = fileSize;
        this.sourceType = sourceType != null ? sourceType : SourceType.PRIMARY;
    }

    public UUID getId() {
        return id;
    }

    public String getTitle() {
        return title;
    }

    public int getWidth() {
        return width;
    }

    public int getHeight() {
        return height;
    }

    public int getFps() {
        return fps;
    }

    public int getTotalTime() {
        return totalTime;
    }

    public long getModifiedTime() {
        return modifiedTime;
    }

    public long getFileSize() {
        return fileSize;
    }

    public SourceType getSourceType() {
        return sourceType;
    }

    @Override
    public String toString() {
        return "ProjectSummary{" +
                "id=" + id +
                ", title='" + title + '\'' +
                ", width=" + width +
                ", height=" + height +
                ", fps=" + fps +
                ", totalTime=" + totalTime +
                ", modifiedTime=" + modifiedTime +
                ", fileSize=" + fileSize +
                ", sourceType=" + sourceType +
                '}';
    }
}
