package com.alightcreative.engine.model.elements;

/**
 * Clean-room model for {@code <camera>} elements.
 */
public class CameraElement extends SceneElement {

    public static final String TAG = "camera";

    private String cameraType = "perspective";
    private float fov = 45.0f;
    private boolean enabled = true;

    // Focus blur / depth-of-field
    private boolean focusBlurEnabled = false;
    private float focusBlurStrength = 0.0f;
    private float focusBlurDistance = 0.0f;

    // Distance fog
    private boolean fogEnabled = false;
    private String fogColor = "#ff000000";
    private float fogNearZ = 0.0f;
    private float fogFarZ = 1000.0f;

    public CameraElement(long id, int startTime, int endTime) {
        super(id, TAG, startTime, endTime);
    }

    @Override
    public ElementCapability getCapabilities() {
        return ElementCapability.CAMERA;
    }

    public String getCameraType() {
        return cameraType;
    }

    public void setCameraType(String cameraType) {
        this.cameraType = cameraType;
    }

    public float getFov() {
        return fov;
    }

    public void setFov(float fov) {
        this.fov = fov;
    }

    public boolean isEnabled() {
        return enabled;
    }

    public void setEnabled(boolean enabled) {
        this.enabled = enabled;
    }

    public boolean isFocusBlurEnabled() {
        return focusBlurEnabled;
    }

    public void setFocusBlurEnabled(boolean focusBlurEnabled) {
        this.focusBlurEnabled = focusBlurEnabled;
    }

    public float getFocusBlurStrength() {
        return focusBlurStrength;
    }

    public void setFocusBlurStrength(float focusBlurStrength) {
        this.focusBlurStrength = focusBlurStrength;
    }

    public float getFocusBlurDistance() {
        return focusBlurDistance;
    }

    public void setFocusBlurDistance(float focusBlurDistance) {
        this.focusBlurDistance = focusBlurDistance;
    }

    public boolean isFogEnabled() {
        return fogEnabled;
    }

    public void setFogEnabled(boolean fogEnabled) {
        this.fogEnabled = fogEnabled;
    }

    public String getFogColor() {
        return fogColor;
    }

    public void setFogColor(String fogColor) {
        this.fogColor = fogColor;
    }

    public float getFogNearZ() {
        return fogNearZ;
    }

    public void setFogNearZ(float fogNearZ) {
        this.fogNearZ = fogNearZ;
    }

    public float getFogFarZ() {
        return fogFarZ;
    }

    public void setFogFarZ(float fogFarZ) {
        this.fogFarZ = fogFarZ;
    }
}
