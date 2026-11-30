package com.alightcreative.engine.account;

/**
 * Clean-room enum for distribution storefronts: GOOGLE_PLAY_STORE, APPLE_APP_STORE, NONE.
 */
public enum LicenseStore {
    GOOGLE_PLAY_STORE("google_play_store"),
    APPLE_APP_STORE("apple_app_store"),
    NONE("none");

    private final String wireValue;

    LicenseStore(String wireValue) {
        this.wireValue = wireValue;
    }

    public String getWireValue() {
        return wireValue;
    }

    public static LicenseStore fromString(String value) {
        if (value == null) return NONE;
        for (LicenseStore store : values()) {
            if (store.wireValue.equalsIgnoreCase(value.trim()) || store.name().equalsIgnoreCase(value.trim())) {
                return store;
            }
        }
        return NONE;
    }
}
