package com.alightcreative.engine.localization;

import java.util.Collections;
import java.util.Map;
import java.util.Objects;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Clean-room localization and string catalog manager supporting dynamic runtime
 * language switching across Alight Motion's 73 locale catalogs with English fallback.
 */
public class LocaleManager {

    private static final LocaleManager INSTANCE = new LocaleManager();

    private final Map<String, Map<String, String>> catalogs = new ConcurrentHashMap<>();
    private String currentLocale = "en";
    private final String fallbackLocale = "en";

    private LocaleManager() {
        initDefaultStrings();
    }

    public static LocaleManager getInstance() {
        return INSTANCE;
    }

    private void initDefaultStrings() {
        Map<String, String> enStrings = new ConcurrentHashMap<>();
        enStrings.put("app_name", "Alight Motion");
        enStrings.put("action_save", "Save");
        enStrings.put("action_export", "Export");
        enStrings.put("action_undo", "Undo");
        enStrings.put("action_redo", "Redo");
        enStrings.put("export_progress", "Exporting %d%%...");
        enStrings.put("err_missing_media", "Media asset not found: %s");
        enStrings.put("err_storage_near_capacity", "Cloud storage is almost full (%d%%)");
        enStrings.put("gated_member_feature", "This feature requires Membership");

        registerCatalog("en", enStrings);

        // Spanish sample bundle
        Map<String, String> esStrings = new ConcurrentHashMap<>();
        esStrings.put("action_save", "Guardar");
        esStrings.put("action_export", "Exportar");
        esStrings.put("action_undo", "Deshacer");
        esStrings.put("action_redo", "Rehacer");
        esStrings.put("export_progress", "Exportando %d%%...");
        esStrings.put("gated_member_feature", "Esta función requiere Membresía");

        registerCatalog("es", esStrings);
    }

    public void registerCatalog(String localeCode, Map<String, String> stringMap) {
        if (localeCode != null && stringMap != null) {
            catalogs.put(localeCode.toLowerCase(), new ConcurrentHashMap<>(stringMap));
        }
    }

    public void setLocale(String localeCode) {
        if (localeCode != null && !localeCode.trim().isEmpty()) {
            this.currentLocale = localeCode.toLowerCase().trim();
        }
    }

    public String getCurrentLocale() {
        return currentLocale;
    }

    /**
     * Resolves a localized string key with automatic fallback to English ("en")
     * and parameter formatting.
     */
    public String getString(String key, Object... args) {
        if (key == null) return "";

        String template = null;
        Map<String, String> activeCatalog = catalogs.get(currentLocale);
        if (activeCatalog != null) {
            template = activeCatalog.get(key);
        }

        // Fallback to English if not found in active locale
        if (template == null && !currentLocale.equals(fallbackLocale)) {
            Map<String, String> enCatalog = catalogs.get(fallbackLocale);
            if (enCatalog != null) {
                template = enCatalog.get(key);
            }
        }

        // If completely missing, return key
        if (template == null) {
            return key;
        }

        if (args != null && args.length > 0) {
            try {
                return String.format(template, args);
            } catch (Exception ignored) {
                return template;
            }
        }

        return template;
    }

    public boolean hasString(String key) {
        if (key == null) return false;
        Map<String, String> activeCatalog = catalogs.get(currentLocale);
        if (activeCatalog != null && activeCatalog.containsKey(key)) {
            return true;
        }
        Map<String, String> enCatalog = catalogs.get(fallbackLocale);
        return enCatalog != null && enCatalog.containsKey(key);
    }
}
