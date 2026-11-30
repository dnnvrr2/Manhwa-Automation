package com.alightcreative.engine.render;

import com.alightcreative.engine.model.effects.VisualEffect;
import java.awt.geom.AffineTransform;
import java.awt.image.BufferedImage;
import java.util.Map;

/** CPU translation of modified APK assets/effects/563.ta (Turbulent Pro).
 * Screen-normal coordinates are intentional: this shader uses acScreenNorm, not local UV.
 * Full-frame content textures are supported. GPU sin accuracy and intermediate precision
 * can change the pseudo-random field; pixel parity requires a device comparison.
 */
public final class TurbulentDisplace {
    private TurbulentDisplace() {}
    private static final Map<String,float[]> PARAMS=Map.ofEntries(
        Map.entry("amount",new float[]{.05f,0,.5f}),Map.entry("scale",new float[]{2,.1f,10}),
        Map.entry("octaves",new float[]{4,1,8}),Map.entry("lacunarity",new float[]{2,1,4}),
        Map.entry("gain",new float[]{.5f,0,1}),Map.entry("xStrength",new float[]{1,0,2}),
        Map.entry("yStrength",new float[]{1,0,2}),Map.entry("warpAmount",new float[]{.25f,0,1}),
        Map.entry("evolution",new float[]{0,0,100}),Map.entry("evolutionSpeed",new float[]{.2f,0,5}),
        Map.entry("seed",new float[]{0,0,100}),Map.entry("mode",new float[]{0,0,1}),
        Map.entry("wrapMode",new float[]{2,0,2}),Map.entry("alpha",new float[]{1,0,1}));
    public static void validate(VisualEffect effect) {
        if(!"com.alightcreative.effects.turbulent_displace".equals(effect.getId()))
            throw new IllegalArgumentException("Unexpected Turbulent Pro effect ID");
        for(String name:effect.getProperties().keySet()) checkName(name);
        for(String name:effect.getAnimatedFloatProperties().keySet()) checkName(name);
        for(String name:PARAMS.keySet()) parameter(effect,name,0);
    }
    private static void checkName(String name) {
        if(!PARAMS.containsKey(name)) throw new UnsupportedOperationException("Unsupported Turbulent Pro parameter "+name);
    }
    private static float parameter(VisualEffect e,String name,float time) {
        float[] p=PARAMS.get(name); float v=EffectParameters.value(e,name,time,p[0]);
        if(v<p[1]||v>p[2]) throw new IllegalArgumentException("Turbulent Pro "+name+" outside ["+p[1]+","+p[2]+"]");
        if((name.equals("mode")||name.equals("wrapMode")) && v!=(int)v)
            throw new IllegalArgumentException("Turbulent Pro selector must be integral: "+name);
        return v;
    }
    public static BufferedImage apply(VisualEffect effect,BufferedImage input,float localTime,double seconds,
                                      AffineTransform localToPixels,float[] halfSize) {
        validate(effect);
        if(!Double.isFinite(seconds)) throw new IllegalArgumentException("Non-finite effect time");
        float amount=parameter(effect,"amount",localTime),scale=parameter(effect,"scale",localTime),
            oct=parameter(effect,"octaves",localTime),lac=parameter(effect,"lacunarity",localTime),
            gain=parameter(effect,"gain",localTime),xs=parameter(effect,"xStrength",localTime),
            ys=parameter(effect,"yStrength",localTime),warp=parameter(effect,"warpAmount",localTime),
            alpha=parameter(effect,"alpha",localTime);
        int mode=(int)parameter(effect,"mode",localTime),wrap=(int)parameter(effect,"wrapMode",localTime);
        float t=parameter(effect,"evolution",localTime)+(float)seconds*parameter(effect,"evolutionSpeed",localTime)
            +parameter(effect,"seed",localTime)*.1234f;
        int w=input.getWidth(),h=input.getHeight(); int[] src=input.getRGB(0,0,w,h,null,0,w),out=new int[src.length];
        NoiseField noise=new NoiseField();
        for(int y=0;y<h;y++) for(int x=0;x<w;x++) {
            float u=(x+.5f)/w,v=(y+.5f)/h,bx=u*scale+t,by=v*scale+t;
            float px=bx+2*warp*noise.fbm(bx+13.1f,by+7.3f,oct,lac,gain),
                  py=by+2*warp*noise.fbm(bx-9.7f,by+2.6f,oct,lac,gain),dx,dy;
            if(mode==0) {
                dx=noise.fbm(px+5.2f,py+1.3f,oct,lac,gain)-.5f;
                dy=noise.fbm(px-3.1f,py+9.9f,oct,lac,gain)-.5f;
            } else {
                dx=(noise.fbm(px,py+.001f,oct,lac,gain)-noise.fbm(px,py-.001f,oct,lac,gain))/.002f;
                dy=-(noise.fbm(px+.001f,py,oct,lac,gain)-noise.fbm(px-.001f,py,oct,lac,gain))/.002f;
            }
            out[y*w+x]=sample(src,w,h,wrap(u+dx*amount*xs,wrap),wrap(v+dy*amount*ys,wrap),alpha);
        }
        BufferedImage result=new BufferedImage(w,h,BufferedImage.TYPE_INT_ARGB);
        result.setRGB(0,0,w,h,out,0,w); return result;
    }
    static float wrap(float uv,int mode) {
        if(mode==1) return fract(uv);
        if(mode==2) return fract(uv*.5f)>=.5f?1-fract(uv):fract(uv);
        return Math.max(0,Math.min(1,uv));
    }
    private static float fract(float x) {return x-(float)Math.floor(x);}
    /** Bounded per-render lattice cache; collisions only recompute the same shader hash. */
    private static final class NoiseField {
    private final long[] keys=new long[4096];
    private final float[] values=new float[4096];
    private final boolean[] occupied=new boolean[4096];
    private float random(float x,float y) {
        long key=(long)Float.floatToRawIntBits(x)<<32 | (Float.floatToRawIntBits(y)&0xffffffffL);
        int slot=(((int)x*73856093)^((int)y*19349663))&4095;
        if(occupied[slot]&&keys[slot]==key) return values[slot];
        float result=fract((float)Math.sin(x*12.9898f+y*78.233f)*43758.5453123f);
        occupied[slot]=true;keys[slot]=key;values[slot]=result;return result;
    }
    private float noise(float x,float y) {
        float ix=(float)Math.floor(x),iy=(float)Math.floor(y),fx=fract(x),fy=fract(y);
        float a=random(ix,iy),b=random(ix+1,iy),c=random(ix,iy+1),d=random(ix+1,iy+1);
        float u=fx*fx*(3-2*fx),v=fy*fy*(3-2*fy);
        return a*(1-u)+b*u+(c-a)*v*(1-u)+(d-b)*u*v;
    }
    private float fbm(float x,float y,float oct,float lac,float gain) {
        float sum=0,amp=.5f,freq=1;
        for(int i=0;i<8&&i<oct;i++) {sum+=amp*noise(x*freq,y*freq);freq*=lac;amp*=gain;}
        return sum;
    }
    }
    /** Bilinear GL-style clamp-to-edge sampling with premultiplied channels. */
    private static int sample(int[] src,int w,int h,float u,float v,float alpha) {
        float fx=u*w-.5f,fy=v*h-.5f;int x0=(int)Math.floor(fx),y0=(int)Math.floor(fy);
        float tx=fx-x0,ty=fy-y0;float a=0,r=0,g=0,b=0;
        for(int j=0;j<2;j++) for(int i=0;i<2;i++) {
            int x=Math.max(0,Math.min(w-1,x0+i)),y=Math.max(0,Math.min(h-1,y0+j)),p=src[y*w+x];
            float weight=(i==0?1-tx:tx)*(j==0?1-ty:ty),pa=(p>>>24)/255f;
            a+=pa*weight;r+=((p>>>16)&255)*pa*weight;g+=((p>>>8)&255)*pa*weight;b+=(p&255)*pa*weight;
        }
        float oa=a*alpha;if(oa<=0)return 0;
        // Shader multiplies alpha only, retaining premultiplied RGB.
        return byteValue(oa*255)<<24|byteValue(r/oa)<<16|byteValue(g/oa)<<8|byteValue(b/oa);
    }
    private static int byteValue(float x) {return Math.max(0,Math.min(255,Math.round(x)));}
}
