package com.alightcreative.engine.model.elements;

import com.alightcreative.engine.model.animation.Keyable;

/**
 * Clean-room model for {@code <text>} elements.
 */
public class TextElement extends SceneElement {

    public static final String TAG = "text";

    private String content = "";
    private float fontSize = 32.0f;
    private String font = "Roboto";
    private float wrapWidth = 0.0f;
    private String align = "left";
    private Keyable<String> fillColor = new Keyable<>("#ffffffff");

    public TextElement(long id, int startTime, int endTime) {
        super(id, TAG, startTime, endTime);
        this.fillType = "color";
    }

    @Override
    public ElementCapability getCapabilities() {
        return ElementCapability.TEXT;
    }

    public String getContent() {
        return content;
    }

    public void setContent(String content) {
        this.content = content != null ? content : "";
    }

    public float getFontSize() {
        return fontSize;
    }

    public void setFontSize(float fontSize) {
        this.fontSize = fontSize;
    }

    public String getFont() {
        return font;
    }

    public void setFont(String font) {
        this.font = font != null ? font : "Roboto";
    }

    public float getWrapWidth() {
        return wrapWidth;
    }

    public void setWrapWidth(float wrapWidth) {
        this.wrapWidth = wrapWidth;
    }

    public String getAlign() {
        return align;
    }

    public void setAlign(String align) {
        this.align = align != null ? align.toLowerCase() : "left";
    }

    public Keyable<String> getFillColor() {
        return fillColor;
    }

    public void setFillColor(Keyable<String> fillColor) {
        if (fillColor != null) {
            this.fillColor = fillColor;
        }
    }

    public com.alightcreative.engine.model.text.StyledText toStyledText() {
        return new com.alightcreative.engine.model.text.StyledText(
                content,
                fontSize,
                com.alightcreative.engine.model.text.StyledTextAlign.fromString(align),
                wrapWidth,
                font
        );
    }
}
