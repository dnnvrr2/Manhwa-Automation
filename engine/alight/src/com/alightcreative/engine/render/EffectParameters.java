package com.alightcreative.engine.render;

import com.alightcreative.engine.model.effects.VisualEffect;
import com.alightcreative.engine.model.animation.Keyable;

/** Evaluate numeric effect parameters at normalized element time. */
public final class EffectParameters {
    private EffectParameters() {}
    public static float value(VisualEffect effect,String name,float time,float fallback) {
        Keyable<Float> animated=effect.getAnimatedFloatProperty(name);
        float value;
        if (animated!=null) value=animated.sample(time,Keyable.FLOAT_INTERPOLATOR);
        else {
            var property=effect.getProperty(name);
            value=property==null?fallback:Float.parseFloat(property.getValue());
        }
        if (!Float.isFinite(value)) throw new IllegalArgumentException("Non-finite effect parameter "+name);
        return value;
    }
}
