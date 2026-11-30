package com.alightcreative.engine.preferences;

import java.util.Objects;

/**
 * Clean-room model representing developer/diagnostic preferences stored in dev_preferences.xml (Lok/d).
 */
public class DeveloperPreferences {

    private boolean showFpsCounter = false;
    private boolean debugGlOverdraw = false;
    private boolean forceSoftwareDecoder = false;
    private boolean logV8Memory = false;
    private boolean bypassSignatureCheck = false;

    public DeveloperPreferences() {}

    public boolean isShowFpsCounter() {
        return showFpsCounter;
    }

    public void setShowFpsCounter(boolean showFpsCounter) {
        this.showFpsCounter = showFpsCounter;
    }

    public boolean isDebugGlOverdraw() {
        return debugGlOverdraw;
    }

    public void setDebugGlOverdraw(boolean debugGlOverdraw) {
        this.debugGlOverdraw = debugGlOverdraw;
    }

    public boolean isForceSoftwareDecoder() {
        return forceSoftwareDecoder;
    }

    public void setForceSoftwareDecoder(boolean forceSoftwareDecoder) {
        this.forceSoftwareDecoder = forceSoftwareDecoder;
    }

    public boolean isLogV8Memory() {
        return logV8Memory;
    }

    public void setLogV8Memory(boolean logV8Memory) {
        this.logV8Memory = logV8Memory;
    }

    public boolean isBypassSignatureCheck() {
        return bypassSignatureCheck;
    }

    public void setBypassSignatureCheck(boolean bypassSignatureCheck) {
        this.bypassSignatureCheck = bypassSignatureCheck;
    }

    @Override
    public boolean equals(Object o) {
        if (this == o) return true;
        if (o == null || getClass() != o.getClass()) return false;
        DeveloperPreferences that = (DeveloperPreferences) o;
        return showFpsCounter == that.showFpsCounter &&
                debugGlOverdraw == that.debugGlOverdraw &&
                forceSoftwareDecoder == that.forceSoftwareDecoder &&
                logV8Memory == that.logV8Memory &&
                bypassSignatureCheck == that.bypassSignatureCheck;
    }

    @Override
    public int hashCode() {
        return Objects.hash(showFpsCounter, debugGlOverdraw, forceSoftwareDecoder, logV8Memory, bypassSignatureCheck);
    }
}
