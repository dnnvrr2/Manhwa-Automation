package com.alightcreative.engine.account;

/**
 * Clean-room license and entitlement evaluator matching
 * {@code com.alightcreative.account.A$xfY.cD(LicenseInfo, Clock)}.
 */
public class EntitlementEvaluator {

    /**
     * Determines whether a given license is active and authorized under the current system clock.
     */
    public static boolean isLicenseActive(LicenseInfo license, long currentEpochMs) {
        if (license == null) {
            return false;
        }

        // 1. Must be marked valid by backend
        if (!license.isValid()) {
            return false;
        }

        // 2. Expiration check against synchronized timestamp (0 = perpetual / promotional lifetime)
        if (license.getExpiresEpochMs() > 0L && currentEpochMs >= license.getExpiresEpochMs()) {
            return false;
        }

        // 3. Must contain a non-empty set of privileges
        if (license.getBenefits().isEmpty() || license.getBitmask() == 0L) {
            return false;
        }

        return true;
    }

    /**
     * Checks if the user is authorized to export renders without the Alight Motion watermark.
     */
    public static boolean canRenderWithoutWatermark(LicenseInfo license, long currentEpochMs) {
        if (!isLicenseActive(license, currentEpochMs)) return false;
        return license.hasBenefit(Benefit.REMOVE_WATERMARK) || license.hasBenefit(Benefit.REMOVE_WATERMARK_ALT);
    }

    /**
     * Checks if 3D Camera objects and focal blur planes are authorized.
     */
    public static boolean canUseCameraObjects(LicenseInfo license, long currentEpochMs) {
        if (!isLicenseActive(license, currentEpochMs)) return false;
        return license.hasBenefit(Benefit.CAMERA_OBJECTS);
    }

    /**
     * Checks if timeline layer parenting transforms are authorized.
     */
    public static boolean canUseLayerParenting(LicenseInfo license, long currentEpochMs) {
        if (!isLicenseActive(license, currentEpochMs)) return false;
        return license.hasBenefit(Benefit.LAYER_PARENTING);
    }

    /**
     * Checks if exporting project packages (.amproject / ZIP) to the cloud is authorized.
     */
    public static boolean canShareProjectPackages(LicenseInfo license, long currentEpochMs) {
        if (!isLicenseActive(license, currentEpochMs)) return false;
        return license.hasBenefit(Benefit.PROJECT_PACKAGE_SHARING) || license.hasBenefit(Benefit.INFINITE_PROJECT_SHARING);
    }

    /**
     * Checks if VIP/Member visual effects are authorized.
     */
    public static boolean canUseMemberEffects(LicenseInfo license, long currentEpochMs) {
        if (!isLicenseActive(license, currentEpochMs)) return false;
        return license.hasBenefit(Benefit.MEMBER_EFFECTS);
    }
}
