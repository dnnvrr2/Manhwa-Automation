package com.alightcreative.engine.model.elements;

import com.alightcreative.engine.model.animation.KeyableTransform;

import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Objects;

/**
 * Base abstract model for all scene elements in the Alight Motion engine.
 * Recovered from {@code com.alightcreative.app.motion.scene.SceneElement} bytecode.
 */
public abstract class SceneElement {
    private String originalXml;
    private String modeledXmlBaseline;

    /** Keeps extensions attached to this object when it moves or its ID changes. */
    public void retainXml(String original, String baseline) { originalXml=original; modeledXmlBaseline=baseline; }
    public String getOriginalXml() { return originalXml; }
    public String getModeledXmlBaseline() { return modeledXmlBaseline; }

    protected long id;
    protected String tag;
    protected String label = "";
    protected boolean hidden = false;
    protected int startTime = 0;
    protected int endTime = 0;
    protected boolean clippingMask = false;
    protected String fillType = "none";
    protected String mediaFillMode = "fill";
    protected String blendingMode = "normal";
    protected String fillImage = null;
    protected String fillVideo = null;
    protected String src = null;
    protected int inTime = 0;
    protected int outTime = Integer.MAX_VALUE;
    protected boolean loop = false;
    protected float speed = 1.0f;
    protected Long parent = null;
    protected String templatePPId = null;
    protected String presetId = null;

    protected KeyableTransform transform = new KeyableTransform();
    protected final Map<String, ElementProperty> properties = new LinkedHashMap<>();
    protected final java.util.List<com.alightcreative.engine.model.effects.VisualEffect> effects = new java.util.ArrayList<>();

    public SceneElement(long id, String tag, int startTime, int endTime) {
        this.id = id;
        this.tag = Objects.requireNonNull(tag, "tag cannot be null");
        this.startTime = startTime;
        this.endTime = endTime;
    }

    public abstract ElementCapability getCapabilities();

    public long getId() {
        return id;
    }

    public void setId(long id) {
        this.id = id;
    }

    public String getTag() {
        return tag;
    }

    public String getLabel() {
        return label;
    }

    public void setLabel(String label) {
        this.label = label != null ? label : "";
    }

    public boolean isHidden() {
        return hidden;
    }

    public void setHidden(boolean hidden) {
        this.hidden = hidden;
    }

    public int getStartTime() {
        return startTime;
    }

    public void setStartTime(int startTime) {
        this.startTime = startTime;
    }

    public int getEndTime() {
        return endTime;
    }

    public void setEndTime(int endTime) {
        this.endTime = endTime;
    }

    public boolean isClippingMask() {
        return clippingMask;
    }

    public void setClippingMask(boolean clippingMask) {
        this.clippingMask = clippingMask;
    }

    public String getFillType() {
        return fillType;
    }

    public void setFillType(String fillType) {
        this.fillType = fillType != null ? fillType.toLowerCase() : "none";
    }

    public String getMediaFillMode() {
        return mediaFillMode;
    }

    public void setMediaFillMode(String mediaFillMode) {
        this.mediaFillMode = mediaFillMode != null ? mediaFillMode.toLowerCase() : "fill";
    }

    public String getBlendingMode() {
        return blendingMode;
    }

    public void setBlendingMode(String blendingMode) {
        this.blendingMode = blendingMode != null ? blendingMode.toLowerCase() : "normal";
    }

    public String getFillImage() {
        return fillImage;
    }

    public void setFillImage(String fillImage) {
        this.fillImage = fillImage;
    }

    public String getFillVideo() {
        return fillVideo;
    }

    public void setFillVideo(String fillVideo) {
        this.fillVideo = fillVideo;
    }

    public String getSrc() {
        return src;
    }

    public void setSrc(String src) {
        this.src = src;
    }

    public int getInTime() {
        return inTime;
    }

    public void setInTime(int inTime) {
        this.inTime = inTime;
    }

    public int getOutTime() {
        return outTime;
    }

    public void setOutTime(int outTime) {
        this.outTime = outTime;
    }

    public boolean isLoop() {
        return loop;
    }

    public void setLoop(boolean loop) {
        this.loop = loop;
    }

    public float getSpeed() {
        return speed;
    }

    public void setSpeed(float speed) {
        this.speed = speed;
    }

    public Long getParent() {
        return parent;
    }

    public void setParent(Long parent) {
        this.parent = parent;
    }

    public String getTemplatePPId() {
        return templatePPId;
    }

    public void setTemplatePPId(String templatePPId) {
        this.templatePPId = templatePPId;
    }

    public String getPresetId() {
        return presetId;
    }

    public void setPresetId(String presetId) {
        this.presetId = presetId;
    }

    public KeyableTransform getTransform() {
        return transform;
    }

    public void setTransform(KeyableTransform transform) {
        if (transform != null) {
            this.transform = transform;
        }
    }

    public Map<String, ElementProperty> getProperties() {
        return Collections.unmodifiableMap(properties);
    }

    public void setProperty(ElementProperty property) {
        if (property != null) {
            properties.put(property.getName(), property);
        }
    }

    public ElementProperty getProperty(String name) {
        return properties.get(name);
    }

    public java.util.List<com.alightcreative.engine.model.effects.VisualEffect> getEffects() {
        return Collections.unmodifiableList(effects);
    }

    public void addEffect(com.alightcreative.engine.model.effects.VisualEffect effect) {
        if (effect != null) {
            effects.add(effect);
        }
    }
}
