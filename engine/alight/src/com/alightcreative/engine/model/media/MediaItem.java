package com.alightcreative.engine.model.media;

import java.util.Objects;

/**
 * Clean-room model representing media assets declared in scene XML
 * (<media uri="..." filename="..." title="..." type="..." size="..." sig="..."/>).
 */
public class MediaItem {

    private String uri;
    private String filename;
    private String title;
    private String type;
    private long size;
    private String sig;

    public MediaItem(String uri, String filename, String title, String type, long size, String sig) {
        this.uri = Objects.requireNonNull(uri, "uri cannot be null");
        this.filename = filename != null ? filename : "";
        this.title = title != null ? title : "";
        this.type = type != null ? type : "application/octet-stream";
        this.size = size;
        this.sig = sig;
    }

    public String getUri() {
        return uri;
    }

    public void setUri(String uri) {
        this.uri = uri;
    }

    public String getFilename() {
        return filename;
    }

    public void setFilename(String filename) {
        this.filename = filename;
    }

    public String getTitle() {
        return title;
    }

    public void setTitle(String title) {
        this.title = title;
    }

    public String getType() {
        return type;
    }

    public void setType(String type) {
        this.type = type;
    }

    public long getSize() {
        return size;
    }

    public void setSize(long size) {
        this.size = size;
    }

    public String getSig() {
        return sig;
    }

    public void setSig(String sig) {
        this.sig = sig;
    }
}
