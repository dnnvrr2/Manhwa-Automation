package com.alightcreative.engine.render;

import com.alightcreative.engine.model.effects.VisualEffect;
import java.awt.image.BufferedImage;
import java.awt.geom.AffineTransform;
import java.util.List;
import java.util.Set;

/** Ordered raster effects. The composition snapshot excludes the current layer. */
public final class EffectPipeline {
    private EffectPipeline() {}
    public static void validate(VisualEffect effect) {
        if (effect.isHidden()) return;
        if ("com.alightcreative.effects.turbulent_displace".equals(effect.getId())) {
            TurbulentDisplace.validate(effect);
            return;
        }
        if (!"com.alightcreative.effects.lift".equals(effect.getId())) throw new UnsupportedOperationException("Unsupported effect "+effect.getId());
        for (String name:effect.getProperties().keySet()) if (!Set.of("fill").contains(name)) throw new UnsupportedOperationException("Unsupported Lift parameter "+name);
        for (String name:effect.getAnimatedFloatProperties().keySet()) if (!Set.of("fill").contains(name)) throw new UnsupportedOperationException("Unsupported Lift parameter "+name);
        EffectParameters.value(effect,"fill",0,0);
    }

    public static BufferedImage apply(List<VisualEffect> effects,BufferedImage layer,BufferedImage composition,
                                      float localTime,double seconds,AffineTransform localToPixels,float[] halfSize) {
        BufferedImage result=layer;
        for (VisualEffect effect:effects) {
            if(effect.isHidden()) continue;
            validate(effect);
            if ("com.alightcreative.effects.lift".equals(effect.getId())) {
                result=lift(result,composition,EffectParameters.value(effect,"fill",localTime,0));
            } else {
                result=TurbulentDisplace.apply(effect,result,localTime,seconds,localToPixels,halfSize);
            }
        }
        return result;
    }

    /** Copy Background: mix(composition * content alpha, content, fill), in premultiplied color. */
    public static BufferedImage lift(BufferedImage content,BufferedImage composition,float fill) {
        if (!Float.isFinite(fill) || fill<0 || fill>1) throw new IllegalArgumentException("Lift fill must be in [0,1]");
        if (content.getWidth()!=composition.getWidth() || content.getHeight()!=composition.getHeight()) throw new IllegalArgumentException("Lift buffers must have matching dimensions");
        int width=content.getWidth(),height=content.getHeight();
        BufferedImage result=new BufferedImage(width,height,BufferedImage.TYPE_INT_ARGB);
        int[] pixels=content.getRGB(0,0,width,height,null,0,width),background=composition.getRGB(0,0,width,height,null,0,width);
        for(int i=0;i<pixels.length;i++) {
            int src=pixels[i],bg=background[i];
            float sourceAlpha=(src>>>24)/255f, backAlpha=(bg>>>24)/255f;
            float alphaFactor=(1-fill)*backAlpha+fill;
            float alpha=sourceAlpha*alphaFactor;
            int value=Math.round(alpha*255)<<24;
            if(alpha>0) for(int shift=16;shift>=0;shift-=8) {
                float premult=(1-fill)*backAlpha*((bg>>shift)&255)+fill*((src>>shift)&255);
                value|=Math.max(0,Math.min(255,Math.round(premult/alphaFactor)))<<shift;
            }
            pixels[i]=value;
        }
        result.setRGB(0,0,width,height,pixels,0,width); return result;
    }
}
