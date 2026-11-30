package com.alightcreative.engine.model.text;

import java.util.Objects;

/**
 * Clean-room data model for styled text formatting matching Alight Motion's
 * StyledText specification.
 */
public class StyledText {

    private String text;
    private float fontSize;
    private StyledTextAlign align;
    private float wrapWidth;
    private String font;
    private float letterSpacing = 0.0f;
    private float lineSpacingMultiplier = 1.0f;

    public StyledText(String text, float fontSize, StyledTextAlign align, float wrapWidth, String font) {
        this.text = text != null ? text : "";
        this.fontSize = fontSize > 0 ? fontSize : 32.0f;
        this.align = align != null ? align : StyledTextAlign.LEFT;
        this.wrapWidth = wrapWidth >= 0 ? wrapWidth : 0.0f;
        this.font = font != null ? font : "Roboto";
    }

    public StyledText(String text, float fontSize) {
        this(text, fontSize, StyledTextAlign.LEFT, 0.0f, "Roboto");
    }

    public String getText() {
        return text;
    }

    public void setText(String text) {
        this.text = text != null ? text : "";
    }

    public float getFontSize() {
        return fontSize;
    }

    public void setFontSize(float fontSize) {
        this.fontSize = fontSize > 0 ? fontSize : 32.0f;
    }

    public StyledTextAlign getAlign() {
        return align;
    }

    public void setAlign(StyledTextAlign align) {
        this.align = align != null ? align : StyledTextAlign.LEFT;
    }

    public float getWrapWidth() {
        return wrapWidth;
    }

    public void setWrapWidth(float wrapWidth) {
        this.wrapWidth = wrapWidth >= 0 ? wrapWidth : 0.0f;
    }

    public String getFont() {
        return font;
    }

    public void setFont(String font) {
        this.font = font != null ? font : "Roboto";
    }

    public float getLetterSpacing() {
        return letterSpacing;
    }

    public void setLetterSpacing(float letterSpacing) {
        this.letterSpacing = letterSpacing;
    }

    public float getLineSpacingMultiplier() {
        return lineSpacingMultiplier;
    }

    public void setLineSpacingMultiplier(float lineSpacingMultiplier) {
        this.lineSpacingMultiplier = lineSpacingMultiplier > 0 ? lineSpacingMultiplier : 1.0f;
    }

    @Override
    public boolean equals(Object o) {
        if (this == o) return true;
        if (o == null || getClass() != o.getClass()) return false;
        StyledText that = (StyledText) o;
        return Float.compare(that.fontSize, fontSize) == 0 &&
                Float.compare(that.wrapWidth, wrapWidth) == 0 &&
                Float.compare(that.letterSpacing, letterSpacing) == 0 &&
                Float.compare(that.lineSpacingMultiplier, lineSpacingMultiplier) == 0 &&
                Objects.equals(text, that.text) &&
                align == that.align &&
                Objects.equals(font, that.font);
    }

    @Override
    public int hashCode() {
        return Objects.hash(text, fontSize, align, wrapWidth, font, letterSpacing, lineSpacingMultiplier);
    }

    @Override
    public String toString() {
        return "StyledText{" +
                "text='" + text + '\'' +
                ", fontSize=" + fontSize +
                ", align=" + align +
                ", wrapWidth=" + wrapWidth +
                ", font='" + font + '\'' +
                '}';
    }
}
