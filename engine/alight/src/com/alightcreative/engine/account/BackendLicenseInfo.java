package com.alightcreative.engine.account;

import java.util.Collections;
import java.util.List;

/**
 * Clean-room network DTO representing the raw license data received from the
 * Alight Creative IAP backend (com.alightcreative.account.BackendLicenseInfo).
 */
public class BackendLicenseInfo {

    private final Boolean valid;
    private final String type;
    private final String productId;
    private final String period;
    private final Boolean autoRenewing;
    private final String orderNumber;
    private final String store;
    private final Long expires;
    private final List<String> benefits;

    public BackendLicenseInfo(
            Boolean valid,
            String type,
            String productId,
            String period,
            Boolean autoRenewing,
            String orderNumber,
            String store,
            Long expires,
            List<String> benefits) {
        this.valid = valid;
        this.type = type;
        this.productId = productId;
        this.period = period;
        this.autoRenewing = autoRenewing;
        this.orderNumber = orderNumber;
        this.store = store;
        this.expires = expires;
        this.benefits = benefits != null ? Collections.unmodifiableList(benefits) : Collections.emptyList();
    }

    public Boolean getValid() {
        return valid;
    }

    public String getType() {
        return type;
    }

    public String getProductId() {
        return productId;
    }

    public String getPeriod() {
        return period;
    }

    public Boolean getAutoRenewing() {
        return autoRenewing;
    }

    public String getOrderNumber() {
        return orderNumber;
    }

    public String getStore() {
        return store;
    }

    public Long getExpires() {
        return expires;
    }

    public List<String> getBenefits() {
        return benefits;
    }
}
