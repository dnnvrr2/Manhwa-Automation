package com.alightcreative.engine.model.elements;

/**
 * Clean-room model for {@code <nullobj>} elements.
 * Spatial transform controller anchor with parenting support.
 */
public class NullElement extends SceneElement {

    public static final String TAG = "nullobj";

    public NullElement(long id, int startTime, int endTime) {
        super(id, TAG, startTime, endTime);
    }

    @Override
    public ElementCapability getCapabilities() {
        return ElementCapability.NULL_OBJ;
    }
}
