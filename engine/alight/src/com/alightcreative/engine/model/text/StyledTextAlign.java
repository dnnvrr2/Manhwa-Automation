package com.alightcreative.engine.model.text;

/**
 * Clean-room enum for text alignment matching Alight Motion's StyledTextAlign:
 * LEFT, CENTER, RIGHT.
 */
public enum StyledTextAlign {
    LEFT("left"),
    CENTER("center"),
    RIGHT("right");

    private final String wireValue;

    StyledTextAlign(String wireValue) {
        this.wireValue = wireValue;
    }

    public String getWireValue() {
        return wireValue;
    }

    public static StyledTextAlign fromString(String value) {
        if (value == null) {
            return LEFT;
        }
        for (StyledTextAlign align : values()) {
            if (align.wireValue.equalsIgnoreCase(value.trim()) || align.name().equalsIgnoreCase(value.trim())) {
                return align;
            }
        }
        return LEFT;
    }
}
