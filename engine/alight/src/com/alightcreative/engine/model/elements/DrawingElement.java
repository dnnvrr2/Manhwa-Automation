package com.alightcreative.engine.model.elements;

/**
 * Clean-room model for {@code <drawing>} elements.
 */
public class DrawingElement extends SceneElement {

    public static final String TAG = "drawing";

    public DrawingElement(long id, int startTime, int endTime) {
        super(id, TAG, startTime, endTime);
    }

    @Override
    public ElementCapability getCapabilities() {
        return ElementCapability.DRAWING;
    }
}
