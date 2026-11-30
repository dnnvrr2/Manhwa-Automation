package com.alightcreative.engine.render;

import java.awt.Color;
import com.alightcreative.engine.model.animation.Keyable;

/** Reference color handling: straight ARGB channels interpolated in sRGB byte space. */
public final class SceneColors {
    private SceneColors() {}
    public static Color parse(String text) {
        if (text==null || !text.matches("#[0-9a-fA-F]{6}([0-9a-fA-F]{2})?")) throw new IllegalArgumentException("Expected an RGB or ARGB hex color");
        long value=Long.parseLong(text.substring(1),16);
        return new Color((int)(text.length()==7?value|0xff000000L:value),true);
    }
    public static Color sample(Keyable<String> track,float time) {
        String value=track.sample(time,(a,b,t)->{
            Color x=parse(a),y=parse(b);
            int red=channel(x.getRed(),y.getRed(),t), green=channel(x.getGreen(),y.getGreen(),t), blue=channel(x.getBlue(),y.getBlue(),t), alpha=channel(x.getAlpha(),y.getAlpha(),t);
            return String.format(java.util.Locale.ROOT,"#%02x%02x%02x%02x",alpha,red,green,blue);
        });
        return parse(value);
    }
    private static int channel(int a,int b,float t) { return Math.max(0,Math.min(255,Math.round(a+(b-a)*t))); }
}
