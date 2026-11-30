package com.alightcreative.engine.account;

/**
 * Clean-room enum for license purchase models: SUBSCRIPTION, PASS, PROMOTIONAL.
 */
public enum LicenseType {
    SUBSCRIPTION("subscription"),
    PASS("pass"),
    PROMOTIONAL("promotional");

    private final String wireValue;

    LicenseType(String wireValue) {
        this.wireValue = wireValue;
    }

    public String getWireValue() {
        return wireValue;
    }

    public static LicenseType fromString(String value) {
        if (value == null) return null;
        for (LicenseType type : values()) {
            if (type.wireValue.equalsIgnoreCase(value.trim()) || type.name().equalsIgnoreCase(value.trim())) {
                return type;
            }
        }
        return null;
    }
}
