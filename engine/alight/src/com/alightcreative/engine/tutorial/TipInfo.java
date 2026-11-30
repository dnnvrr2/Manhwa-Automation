package com.alightcreative.engine.tutorial;

import java.util.Objects;

/**
 * Clean-room model for workflow tips in the tutorial feed.
 */
public class TipInfo {

    private final String title;
    private final String desc;
    private final String textColorHex;

    public TipInfo(String title, String desc, String textColorHex) {
        this.title = Objects.requireNonNull(title, "title cannot be null");
        this.desc = desc != null ? desc : "";
        this.textColorHex = textColorHex != null ? textColorHex : "#ffffffff";
    }

    public String getTitle() {
        return title;
    }

    public String getDesc() {
        return desc;
    }

    public String getTextColorHex() {
        return textColorHex;
    }

    @Override
    public boolean equals(Object o) {
        if (this == o) return true;
        if (o == null || getClass() != o.getClass()) return false;
        TipInfo that = (TipInfo) o;
        return Objects.equals(title, that.title) &&
                Objects.equals(desc, that.desc) &&
                Objects.equals(textColorHex, that.textColorHex);
    }

    @Override
    public int hashCode() {
        return Objects.hash(title, desc, textColorHex);
    }
}
