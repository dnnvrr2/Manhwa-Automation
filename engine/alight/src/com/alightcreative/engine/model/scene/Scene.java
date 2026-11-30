package com.alightcreative.engine.model.scene;

import com.alightcreative.engine.model.elements.SceneElement;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Objects;

/**
 * Clean-room representation of an Alight Motion Scene.
 * Implements the verified Next-ID algorithm and metadata schemas from bytecode evidence.
 */
public class Scene {
    private String originalXml;
    private String modeledXmlBaseline;

    /** Interchange snapshot used to preserve fields that the editable model does not yet expose. */
    public void retainXml(String original, String baseline) {
        originalXml = original;
        modeledXmlBaseline = baseline;
    }
    public String getOriginalXml() { return originalXml; }
    public String getModeledXmlBaseline() { return modeledXmlBaseline; }

    private String title = "Untitled Scene";
    private int width = 1280;
    private int height = 720;
    private int exportWidth = 1280;
    private int exportHeight = 720;
    private String precompose = "dynamicResolution";
    private String bgcolor = "#ff000000";
    private int totalTime = 600;
    private int fps = 30;
    private long modifiedTime = System.currentTimeMillis();
    private int amver = 1028417;
    private int ffver = 106;
    private String am = "com.alightcreative.motion/5.0.273.1028417";
    private String amplatform = "android";
    private String retime = "freeze";
    private boolean retimeAdaptFPS = false;

    private final List<SceneElement> elements = new ArrayList<>();
    private final List<com.alightcreative.engine.model.media.MediaItem> mediaItems = new ArrayList<>();
    private final List<Long> bookmarks = new ArrayList<>();

    // Static counter tracked as recovered from SceneKt.lastUsedElementId
    private static long lastUsedElementId = 0L;

    public Scene() {}

    public Scene(String title, int width, int height, int fps, int totalTime) {
        this.title = title != null ? title : "";
        this.width = width;
        this.height = height;
        this.exportWidth = width;
        this.exportHeight = height;
        this.fps = fps;
        this.totalTime = totalTime;
    }

    /**
     * Recovered from {@code SceneKt.getNextAvailableId}:
     * Maximum of immediate scene element IDs and the static {@code lastUsedElementId}, plus one.
     */
    public synchronized long nextAvailableId() {
        Long maxChildId = null;
        for (SceneElement element : elements) {
            long elemId = element.getId();
            if (maxChildId == null || elemId > maxChildId) {
                maxChildId = elemId;
            }
        }
        long nextId = Math.max(lastUsedElementId, maxChildId != null ? maxChildId : 0L) + 1;
        lastUsedElementId = nextId;
        return nextId;
    }

    public static synchronized void setLastUsedElementId(long id) {
        lastUsedElementId = id;
    }

    public static synchronized long getLastUsedElementId() {
        return lastUsedElementId;
    }

    public List<SceneElement> getElements() {
        return Collections.unmodifiableList(elements);
    }

    public void addElement(SceneElement element) {
        if (element != null) {
            elements.add(element);
            if (element.getId() > lastUsedElementId) {
                lastUsedElementId = element.getId();
            }
        }
    }

    public boolean removeElement(long id) {
        return elements.removeIf(elem -> elem.getId() == id);
    }

    public SceneElement getElementById(long id) {
        for (SceneElement elem : elements) {
            if (elem.getId() == id) {
                return elem;
            }
        }
        return null;
    }

    public int getElementCount() {
        return elements.size();
    }

    public void clearElements() {
        elements.clear();
    }

    public List<com.alightcreative.engine.model.media.MediaItem> getMediaItems() {
        return Collections.unmodifiableList(mediaItems);
    }

    public void addMediaItem(com.alightcreative.engine.model.media.MediaItem item) {
        if (item != null) {
            mediaItems.add(item);
        }
    }

    public List<Long> getBookmarks() {
        return Collections.unmodifiableList(bookmarks);
    }

    public void addBookmark(long t) {
        bookmarks.add(t);
    }

    // --- Getters & Setters ---

    public String getTitle() {
        return title;
    }

    public void setTitle(String title) {
        this.title = title != null ? title : "";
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

    public int getExportWidth() {
        return exportWidth;
    }

    public void setExportWidth(int exportWidth) {
        this.exportWidth = exportWidth;
    }

    public int getExportHeight() {
        return exportHeight;
    }

    public void setExportHeight(int exportHeight) {
        this.exportHeight = exportHeight;
    }

    public String getPrecompose() {
        return precompose;
    }

    public void setPrecompose(String precompose) {
        this.precompose = precompose;
    }

    public String getBgcolor() {
        return bgcolor;
    }

    public void setBgcolor(String bgcolor) {
        this.bgcolor = bgcolor != null ? bgcolor : "#ff000000";
    }

    public int getTotalTime() {
        return totalTime;
    }

    public void setTotalTime(int totalTime) {
        this.totalTime = totalTime;
    }

    public int getFps() {
        return fps;
    }

    public void setFps(int fps) {
        this.fps = fps;
    }

    public long getModifiedTime() {
        return modifiedTime;
    }

    public void setModifiedTime(long modifiedTime) {
        this.modifiedTime = modifiedTime;
    }

    public int getAmver() {
        return amver;
    }

    public void setAmver(int amver) {
        this.amver = amver;
    }

    public int getFfver() {
        return ffver;
    }

    public void setFfver(int ffver) {
        this.ffver = ffver;
    }

    public String getAm() {
        return am;
    }

    public void setAm(String am) {
        this.am = am;
    }

    public String getAmplatform() {
        return amplatform;
    }

    public void setAmplatform(String amplatform) {
        this.amplatform = amplatform;
    }

    public String getRetime() {
        return retime;
    }

    public void setRetime(String retime) {
        this.retime = retime;
    }

    public boolean isRetimeAdaptFPS() {
        return retimeAdaptFPS;
    }

    public void setRetimeAdaptFPS(boolean retimeAdaptFPS) {
        this.retimeAdaptFPS = retimeAdaptFPS;
    }
}
