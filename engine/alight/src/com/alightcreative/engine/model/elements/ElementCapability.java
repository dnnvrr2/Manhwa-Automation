package com.alightcreative.engine.model.elements;

/**
 * Capability matrix flags recovered from classes2.dex *ElementTypeImpl.<clinit>.
 * Strictly governs whether properties are serialized to or accepted from XML.
 */
public class ElementCapability {
    public final boolean hasBlendingMode;
    public final boolean hasBorderAndShadow;
    public final boolean hasFillColor;
    public final boolean hasFillGradient;
    public final boolean hasFillImage;
    public final boolean hasFillType;
    public final boolean hasFillVideo;
    public final boolean hasGain;
    public final boolean hasNestedScene;
    public final boolean hasOpacity;
    public final boolean hasOutline;
    public final boolean hasSourceMedia;
    public final boolean hasStroke;
    public final boolean hasText;
    public final boolean hasTransform;
    public final boolean hasVisualContent;
    public final boolean hasVisualEffects;
    public final boolean hasVolume;
    public final boolean isRenderable;

    // Backward-compatible convenience aliases
    public final boolean supportsFill;
    public final boolean supportsStroke;
    public final boolean supportsTransform;
    public final boolean supportsOpacity;
    public final boolean supportsBlending;
    public final boolean supportsEffects;

    public ElementCapability(boolean hasBlendingMode, boolean hasBorderAndShadow, boolean hasFillColor,
                             boolean hasFillGradient, boolean hasFillImage, boolean hasFillType,
                             boolean hasFillVideo, boolean hasGain, boolean hasNestedScene,
                             boolean hasOpacity, boolean hasOutline, boolean hasSourceMedia,
                             boolean hasStroke, boolean hasText, boolean hasTransform,
                             boolean hasVisualContent, boolean hasVisualEffects, boolean hasVolume,
                             boolean isRenderable) {
        this.hasBlendingMode = hasBlendingMode;
        this.hasBorderAndShadow = hasBorderAndShadow;
        this.hasFillColor = hasFillColor;
        this.hasFillGradient = hasFillGradient;
        this.hasFillImage = hasFillImage;
        this.hasFillType = hasFillType;
        this.hasFillVideo = hasFillVideo;
        this.hasGain = hasGain;
        this.hasNestedScene = hasNestedScene;
        this.hasOpacity = hasOpacity;
        this.hasOutline = hasOutline;
        this.hasSourceMedia = hasSourceMedia;
        this.hasStroke = hasStroke;
        this.hasText = hasText;
        this.hasTransform = hasTransform;
        this.hasVisualContent = hasVisualContent;
        this.hasVisualEffects = hasVisualEffects;
        this.hasVolume = hasVolume;
        this.isRenderable = isRenderable;

        this.supportsFill = hasFillColor || hasFillType;
        this.supportsStroke = hasStroke;
        this.supportsTransform = hasTransform;
        this.supportsOpacity = hasOpacity;
        this.supportsBlending = hasBlendingMode;
        this.supportsEffects = hasVisualEffects;
    }

    public static final ElementCapability SHAPE = new ElementCapability(
            true, true, true, true, true, true, true, true, false,
            true, true, false, true, false, true, true, true, false, true);

    public static final ElementCapability TEXT = new ElementCapability(
            true, true, true, true, true, true, true, true, false,
            true, false, false, true, true, true, true, true, false, true);

    public static final ElementCapability DRAWING = new ElementCapability(
            true, true, true, true, true, true, true, true, false,
            true, false, false, false, false, true, true, true, false, true);

    public static final ElementCapability EMBED_SCENE = new ElementCapability(
            true, true, true, true, true, true, true, true, true,
            true, false, false, false, false, true, true, true, false, true);

    public static final ElementCapability CAMERA = new ElementCapability(
            false, false, false, false, false, false, false, false, false,
            false, false, false, false, false, true, false, true, false, true);

    public static final ElementCapability AUDIO = new ElementCapability(
            false, false, false, false, false, false, false, true, false,
            false, false, true, false, false, false, false, false, true, false);

    public static final ElementCapability NULL_OBJ = new ElementCapability(
            false, false, false, false, false, false, false, false, false,
            false, false, false, false, false, true, false, true, false, true);
}
