package com.alightcreative.engine.model.text;

import java.util.Objects;

/**
 * Clean-room descriptor for fonts and typefaces in the Alight Motion text engine.
 */
public class FontDescriptor {

    public enum FontStyle {
        REGULAR,
        BOLD,
        ITALIC,
        BOLD_ITALIC
    }

    private final String name;
    private final String family;
    private final FontStyle style;
    private final String assetUri;
    private final float ascentRatio;   // Typically ~0.8f of font size
    private final float descentRatio;  // Typically ~0.2f of font size
    private final int unitsPerEm;

    public FontDescriptor(String name, String family, FontStyle style, String assetUri, float ascentRatio, float descentRatio, int unitsPerEm) {
        this.name = Objects.requireNonNull(name, "font name cannot be null");
        this.family = family != null ? family : name;
        this.style = style != null ? style : FontStyle.REGULAR;
        this.assetUri = assetUri != null ? assetUri : "";
        this.ascentRatio = ascentRatio > 0 ? ascentRatio : 0.8f;
        this.descentRatio = descentRatio > 0 ? descentRatio : 0.2f;
        this.unitsPerEm = unitsPerEm > 0 ? unitsPerEm : 1000;
    }

    public FontDescriptor(String name, String family, FontStyle style, String assetUri) {
        this(name, family, style, assetUri, 0.8f, 0.2f, 1000);
    }

    public static FontDescriptor defaultFont() {
        return new FontDescriptor("Roboto", "Roboto", FontStyle.REGULAR, "system://fonts/Roboto-Regular.ttf");
    }

    public String getName() {
        return name;
    }

    public String getFamily() {
        return family;
    }

    public FontStyle getStyle() {
        return style;
    }

    public String getAssetUri() {
        return assetUri;
    }

    public float getAscentRatio() {
        return ascentRatio;
    }

    public float getDescentRatio() {
        return descentRatio;
    }

    public int getUnitsPerEm() {
        return unitsPerEm;
    }

    public float calculateAscent(float fontSize) {
        return fontSize * ascentRatio;
    }

    public float calculateDescent(float fontSize) {
        return fontSize * descentRatio;
    }

    public float calculateLineHeight(float fontSize, float lineSpacingMultiplier) {
        return (calculateAscent(fontSize) + calculateDescent(fontSize)) * lineSpacingMultiplier;
    }

    @Override
    public boolean equals(Object o) {
        if (this == o) return true;
        if (o == null || getClass() != o.getClass()) return false;
        FontDescriptor that = (FontDescriptor) o;
        return Objects.equals(name, that.name) &&
                Objects.equals(family, that.family) &&
                style == that.style;
    }

    @Override
    public int hashCode() {
        return Objects.hash(name, family, style);
    }

    @Override
    public String toString() {
        return "FontDescriptor{" +
                "name='" + name + '\'' +
                ", family='" + family + '\'' +
                ", style=" + style +
                ", assetUri='" + assetUri + '\'' +
                '}';
    }
}
