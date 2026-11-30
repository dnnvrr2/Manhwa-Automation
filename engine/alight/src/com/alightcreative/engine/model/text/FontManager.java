package com.alightcreative.engine.model.text;

import java.util.Map;
import java.util.Objects;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.locks.ReentrantLock;

/**
 * Clean-room font cache and resolution manager matching Alight Motion's
 * fontHandlerInitLock and styledTextCache patterns.
 */
public class FontManager {

    private static final FontManager INSTANCE = new FontManager();

    private final ReentrantLock fontHandlerInitLock = new ReentrantLock();
    private final Map<String, FontDescriptor> fontRegistry = new ConcurrentHashMap<>();
    private final Map<String, String> fontAliases = new ConcurrentHashMap<>();

    private FontManager() {
        initDefaultFonts();
    }

    public static FontManager getInstance() {
        return INSTANCE;
    }

    private void initDefaultFonts() {
        FontDescriptor robotoRegular = FontDescriptor.defaultFont();
        FontDescriptor robotoBold = new FontDescriptor("Roboto-Bold", "Roboto", FontDescriptor.FontStyle.BOLD, "system://fonts/Roboto-Bold.ttf");
        FontDescriptor robotoItalic = new FontDescriptor("Roboto-Italic", "Roboto", FontDescriptor.FontStyle.ITALIC, "system://fonts/Roboto-Italic.ttf");
        
        registerFont(robotoRegular);
        registerFont(robotoBold);
        registerFont(robotoItalic);

        fontAliases.put("sans-serif", "Roboto");
        fontAliases.put("default", "Roboto");
        fontAliases.put("roboto", "Roboto");
    }

    public void registerFont(FontDescriptor font) {
        Objects.requireNonNull(font, "font cannot be null");
        fontHandlerInitLock.lock();
        try {
            fontRegistry.put(font.getName().toLowerCase(), font);
        } finally {
            fontHandlerInitLock.unlock();
        }
    }

    public void registerAlias(String alias, String targetFontName) {
        if (alias != null && targetFontName != null) {
            fontAliases.put(alias.toLowerCase(), targetFontName);
        }
    }

    public FontDescriptor resolveFont(String fontName) {
        if (fontName == null || fontName.trim().isEmpty()) {
            return fontRegistry.get("roboto");
        }
        String key = fontName.trim().toLowerCase();
        if (fontAliases.containsKey(key)) {
            key = fontAliases.get(key).toLowerCase();
        }
        FontDescriptor font = fontRegistry.get(key);
        if (font != null) {
            return font;
        }
        // Try family match
        for (FontDescriptor desc : fontRegistry.values()) {
            if (desc.getFamily().equalsIgnoreCase(fontName)) {
                return desc;
            }
        }
        // Fallback to default
        return fontRegistry.getOrDefault("roboto", FontDescriptor.defaultFont());
    }

    public boolean hasFont(String fontName) {
        if (fontName == null) return false;
        String key = fontName.trim().toLowerCase();
        return fontRegistry.containsKey(key) || fontAliases.containsKey(key);
    }

    public void clear() {
        fontHandlerInitLock.lock();
        try {
            fontRegistry.clear();
            fontAliases.clear();
            initDefaultFonts();
        } finally {
            fontHandlerInitLock.unlock();
        }
    }

    /**
     * Estimates character advance width given character and fontSize.
     * Uses proportional metric factors approximating standard sans-serif proportions.
     */
    public float getCharAdvance(char c, float fontSize) {
        if (c == ' ' || c == '\u00A0') return fontSize * 0.28f;
        if (c == '\t') return fontSize * 1.12f;
        if (c == 'i' || c == 'l' || c == 'j' || c == '!' || c == '|' || c == ':' || c == ';' || c == '.' || c == '\'') return fontSize * 0.26f;
        if (c == 'f' || c == 'r' || c == 't' || c == 'I') return fontSize * 0.35f;
        if (c == 'm' || c == 'w' || c == 'M' || c == 'W') return fontSize * 0.82f;
        if (Character.isUpperCase(c)) return fontSize * 0.65f;
        if (Character.isDigit(c)) return fontSize * 0.55f;
        return fontSize * 0.50f;
    }

    /**
     * Computes the advance width of a string token at a given font size.
     */
    public float measureStringWidth(String s, float fontSize, float letterSpacing) {
        if (s == null || s.isEmpty()) return 0.0f;
        float width = 0.0f;
        for (int i = 0; i < s.length(); i++) {
            width += getCharAdvance(s.charAt(i), fontSize) + letterSpacing;
        }
        return width;
    }
}
