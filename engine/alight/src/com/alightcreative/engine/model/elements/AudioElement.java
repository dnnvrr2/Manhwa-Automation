package com.alightcreative.engine.model.elements;

import com.alightcreative.engine.model.animation.Keyable;

/**
 * Clean-room model for {@code <audio>} elements.
 */
public class AudioElement extends SceneElement {

    public static final String TAG = "audio";

    private Keyable<Float> gain = new Keyable<>(1.0f);

    public AudioElement(long id, int startTime, int endTime) {
        super(id, TAG, startTime, endTime);
    }

    @Override
    public ElementCapability getCapabilities() {
        return ElementCapability.AUDIO;
    }

    public Keyable<Float> getGain() {
        return gain;
    }

    public void setGain(Keyable<Float> gain) {
        if (gain != null) {
            this.gain = gain;
        }
    }
}
