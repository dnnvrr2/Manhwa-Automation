package com.alightcreative.engine.account;

/**
 * Clean-room enum representing the 11 entitlement capabilities and benefit privileges
 * recovered from bytecode {@code LVbv/mW;} in Alight Motion.
 */
public enum Benefit {
    REMOVE_WATERMARK("RemoveWatermark", 0),       // 1 << 0 = 1
    REMOVE_WATERMARK_ALT("RemoveWatermarkAlt", 1),// 1 << 1 = 2
    PREMIUM_FEATURES("PremiumFeatures", 2),       // 1 << 2 = 4
    MEMBER_EFFECTS("MemberEffects", 3),           // 1 << 3 = 8
    PROJECT_PACKAGE_SHARING("ProjectPackageSharing", 4), // 1 << 4 = 16
    FUTURE_MEMBER_FEATURES("FutureMemberFeatures", 5),   // 1 << 5 = 32
    INFINITE_PROJECT_SHARING("InfiniteProjectSharing", 6), // 1 << 6 = 64
    ADVANCED_EASING("AdvancedEasing", 7),         // 1 << 7 = 128
    LAYER_PARENTING("LayerParenting", 8),         // 1 << 8 = 256
    CAMERA_OBJECTS("CameraObjects", 9),           // 1 << 9 = 512
    CLOUD_STORAGE_LOW("CloudStorageLow", 10),     // 1 << 10 = 1024
    CLOUD_STORAGE_HIGH("CloudStorageHigh", 11);   // 1 << 11 = 2048

    private final String identifier;
    private final int bitShift;
    private final long mask;

    Benefit(String identifier, int bitShift) {
        this.identifier = identifier;
        this.bitShift = bitShift;
        this.mask = 1L << bitShift;
    }

    public String getIdentifier() {
        return identifier;
    }

    public int getBitShift() {
        return bitShift;
    }

    public long getMask() {
        return mask;
    }

    public static Benefit fromIdentifier(String identifier) {
        if (identifier == null) return null;
        for (Benefit benefit : values()) {
            if (benefit.identifier.equalsIgnoreCase(identifier.trim()) || benefit.name().equalsIgnoreCase(identifier.trim())) {
                return benefit;
            }
        }
        return null;
    }
}
