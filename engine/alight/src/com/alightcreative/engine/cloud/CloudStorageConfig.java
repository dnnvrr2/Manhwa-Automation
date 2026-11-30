package com.alightcreative.engine.cloud;

import com.alightcreative.engine.account.Benefit;
import com.alightcreative.engine.account.BenefitBitmask;

/**
 * Clean-room model for cloud backup storage tier configuration fetched from Firestore
 * collection client_config/cloud_storage.
 */
public class CloudStorageConfig {

    private final long highTierBytes;  // e.g. 50 GB
    private final long lowTierBytes;   // e.g. 10 GB
    private final long defaultBytes;   // e.g. 500 MB

    public CloudStorageConfig(long highTierBytes, long lowTierBytes, long defaultBytes) {
        this.highTierBytes = highTierBytes > 0 ? highTierBytes : 50L * 1024L * 1024L * 1024L;
        this.lowTierBytes = lowTierBytes > 0 ? lowTierBytes : 10L * 1024L * 1024L * 1024L;
        this.defaultBytes = defaultBytes >= 0 ? defaultBytes : 500L * 1024L * 1024L;
    }

    public static CloudStorageConfig defaultConfiguration() {
        return new CloudStorageConfig(
                50L * 1024L * 1024L * 1024L,
                10L * 1024L * 1024L * 1024L,
                500L * 1024L * 1024L
        );
    }

    public long getHighTierBytes() {
        return highTierBytes;
    }

    public long getLowTierBytes() {
        return lowTierBytes;
    }

    public long getDefaultBytes() {
        return defaultBytes;
    }

    /**
     * Determines user's allowed storage quota based on active account benefit bitmask.
     */
    public long getQuotaForBenefits(long benefitBitmask) {
        if (BenefitBitmask.hasBenefit(benefitBitmask, Benefit.CLOUD_STORAGE_HIGH)) {
            return highTierBytes;
        } else if (BenefitBitmask.hasBenefit(benefitBitmask, Benefit.CLOUD_STORAGE_LOW)) {
            return lowTierBytes;
        } else {
            return defaultBytes;
        }
    }
}
