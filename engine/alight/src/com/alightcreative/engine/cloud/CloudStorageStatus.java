package com.alightcreative.engine.cloud;

/**
 * Clean-room runtime model representing user cloud storage usage and quota limits.
 * Recovered from {@code com.alightcreative.backup.model.CloudStorageStatus}.
 */
public class CloudStorageStatus {

    private final long allowedStorage;
    private final long usedStorage;
    private final long availableStorage;

    public CloudStorageStatus(long allowedStorage, long usedStorage) {
        this.allowedStorage = Math.max(0L, allowedStorage);
        this.usedStorage = Math.max(0L, usedStorage);
        this.availableStorage = Math.max(0L, this.allowedStorage - this.usedStorage);
    }

    public long getAllowedStorage() {
        return allowedStorage;
    }

    public long getUsedStorage() {
        return usedStorage;
    }

    public long getAvailableStorage() {
        return availableStorage;
    }

    public double getUsageFraction() {
        if (allowedStorage <= 0L) return 1.0;
        return (double) usedStorage / (double) allowedStorage;
    }

    public int getUsagePercentage() {
        return (int) Math.round(getUsageFraction() * 100.0);
    }

    /**
     * Determines whether storage usage has reached or exceeded the 90% alert threshold.
     */
    public boolean isNearCapacity() {
        return getUsageFraction() >= 0.90;
    }

    /**
     * Determines whether storage quota is completely full.
     */
    public boolean isExceeded() {
        return usedStorage >= allowedStorage && allowedStorage > 0L;
    }
}
