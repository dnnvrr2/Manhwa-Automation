package com.alightcreative.engine.account;

import java.util.Collections;
import java.util.EnumSet;
import java.util.Objects;
import java.util.Set;

/**
 * Clean-room domain model representing active license entitlements.
 * Recovered from {@code com.alightcreative.account.LicenseInfo}.
 */
public class LicenseInfo {

    private final boolean valid;
    private final LicenseType type;
    private final String productId;
    private final LicenseStore store;
    private final long expiresEpochMs;
    private final Set<Benefit> benefits;
    private final long bitmask;

    public LicenseInfo(
            boolean valid,
            LicenseType type,
            String productId,
            LicenseStore store,
            long expiresEpochMs,
            Set<Benefit> benefits) {
        this.valid = valid;
        this.type = type != null ? type : LicenseType.SUBSCRIPTION;
        this.productId = productId != null ? productId : "";
        this.store = store != null ? store : LicenseStore.NONE;
        this.expiresEpochMs = expiresEpochMs;
        this.benefits = (benefits != null && !benefits.isEmpty())
                ? Collections.unmodifiableSet(EnumSet.copyOf(benefits))
                : Collections.emptySet();
        this.bitmask = BenefitBitmask.computeBitmask(this.benefits);
    }

    public static LicenseInfo fromBackend(BackendLicenseInfo backend) {
        if (backend == null) {
            return new LicenseInfo(false, LicenseType.SUBSCRIPTION, "", LicenseStore.NONE, 0L, Collections.emptySet());
        }
        boolean valid = Boolean.TRUE.equals(backend.getValid());
        LicenseType type = LicenseType.fromString(backend.getType());
        LicenseStore store = LicenseStore.fromString(backend.getStore());
        long expires = backend.getExpires() != null ? backend.getExpires() : 0L;

        Set<Benefit> benefitSet = EnumSet.noneOf(Benefit.class);
        if (backend.getBenefits() != null) {
            for (String bStr : backend.getBenefits()) {
                Benefit b = Benefit.fromIdentifier(bStr);
                if (b != null) {
                    benefitSet.add(b);
                }
            }
        }

        return new LicenseInfo(valid, type, backend.getProductId(), store, expires, benefitSet);
    }

    public boolean isValid() {
        return valid;
    }

    public LicenseType getType() {
        return type;
    }

    public String getProductId() {
        return productId;
    }

    public LicenseStore getStore() {
        return store;
    }

    public long getExpiresEpochMs() {
        return expiresEpochMs;
    }

    public Set<Benefit> getBenefits() {
        return benefits;
    }

    public long getBitmask() {
        return bitmask;
    }

    public boolean hasBenefit(Benefit benefit) {
        return BenefitBitmask.hasBenefit(bitmask, benefit);
    }
}
