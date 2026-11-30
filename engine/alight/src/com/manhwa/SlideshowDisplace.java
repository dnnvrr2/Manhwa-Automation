package com.manhwa;

import java.awt.image.BufferedImage;

/** Optimized native slideshow preset. The low-frequency displacement field is
 * interpolated on an at-most-eight-pixel grid. Image sampling stays full resolution.
 * Only for the opaque fitted composition, FBM mode, scale .4 and four octaves.
 * The general recovered renderer remains unchanged as the reference implementation.
 */
public final class SlideshowDisplace {
    private SlideshowDisplace() {}
    public static BufferedImage apply(BufferedImage input,double seconds,float strength,float speed) {
        float amount=strength/1000,xs=1,ys=1;
        int wrap=2;
        int w=input.getWidth(),h=input.getHeight(); int[] src=input.getRGB(0,0,w,h,null,0,w),out=new int[src.length];
        Field field=field(w,h,seconds,speed);
        int step=field.step,columns=field.columns,rows=field.rows;
        float[] fieldX=field.x,fieldY=field.y;
        for(int y=0;y<h;y++) for(int x=0;x<w;x++) {
            int gx=x/step,gy=y/step,a=gy*columns+gx;
            float dx=fieldX[a],dy=fieldY[a];
            if(step>1) {
                int b=gy*columns+Math.min(gx+1,columns-1);
                int c=Math.min(gy+1,rows-1)*columns+gx,d=c+Math.min(1,columns-1-gx);
                float tx=(x%step)/(float)step,ty=(y%step)/(float)step;
                dx=(fieldX[a]*(1-tx)+fieldX[b]*tx)*(1-ty)+(fieldX[c]*(1-tx)+fieldX[d]*tx)*ty;
                dy=(fieldY[a]*(1-tx)+fieldY[b]*tx)*(1-ty)+(fieldY[c]*(1-tx)+fieldY[d]*tx)*ty;
            }
            float u=(x+.5f)/w,v=(y+.5f)/h;
            float su=wrap(u+dx*amount*xs,wrap),sv=wrap(v+dy*amount*ys,wrap);
            out[y*w+x]=sampleOpaque(src,w,h,su,sv);
        }
        BufferedImage result=new BufferedImage(w,h,BufferedImage.TYPE_INT_ARGB);
        result.setRGB(0,0,w,h,out,0,w); return result;
    }
    public static final class Field {
        public final int step,columns,rows;
        public final float[] x,y;
        private Field(int step,int columns,int rows,float[] x,float[] y) {
            this.step=step;this.columns=columns;this.rows=rows;this.x=x;this.y=y;
        }
    }
    /** The exact same CPU lattice feeds both CPU and GPU image sampling. */
    public static Field field(int w,int h,double seconds,float speed) {
        int step=Math.max(1,Math.min(8,Math.min(w,h)/128));
        float scale=.4f,oct=4,lac=2.02f,gain=.5f,warp=.25f,t=(float)seconds*speed;
        NoiseField noise=new NoiseField();
        int columns=(w-1+step-1)/step+1,rows=(h-1+step-1)/step+1;
        float[] fieldX=new float[columns*rows],fieldY=new float[columns*rows];
        for(int gy=0;gy<rows;gy++) for(int gx=0;gx<columns;gx++) {
            float u=(gx*step+.5f)/w,v=(gy*step+.5f)/h,bx=u*scale+t,by=v*scale+t;
            float px=bx+2*warp*noise.fbm(bx+13.1f,by+7.3f,oct,lac,gain),
                  py=by+2*warp*noise.fbm(bx-9.7f,by+2.6f,oct,lac,gain),dx,dy;
            dx=noise.fbm(px+5.2f,py+1.3f,oct,lac,gain)-.5f;
            dy=noise.fbm(px-3.1f,py+9.9f,oct,lac,gain)-.5f;
            fieldX[gy*columns+gx]=dx; fieldY[gy*columns+gx]=dy;
        }
        return new Field(step,columns,rows,fieldX,fieldY);
    }
    private static float wrap(float uv,int mode) {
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
    /** Slideshow compositions are fitted onto opaque black before displacement. */
    private static int sampleOpaque(int[] src,int w,int h,float u,float v) {
        float fx=u*w-.5f,fy=v*h-.5f;
        int ix=(int)Math.floor(fx),iy=(int)Math.floor(fy);
        float tx=fx-ix,ty=fy-iy;
        int x0=Math.max(0,Math.min(w-1,ix)),x1=Math.max(0,Math.min(w-1,ix+1));
        int y0=Math.max(0,Math.min(h-1,iy))*w,y1=Math.max(0,Math.min(h-1,iy+1))*w;
        int a=src[y0+x0],b=src[y0+x1],c=src[y1+x0],d=src[y1+x1];
        float wa=(1-tx)*(1-ty),wb=tx*(1-ty),wc=(1-tx)*ty,wd=tx*ty;
        int r=Math.round(((a>>16)&255)*wa+((b>>16)&255)*wb+((c>>16)&255)*wc+((d>>16)&255)*wd);
        int g=Math.round(((a>>8)&255)*wa+((b>>8)&255)*wb+((c>>8)&255)*wc+((d>>8)&255)*wd);
        int blue=Math.round((a&255)*wa+(b&255)*wb+(c&255)*wc+(d&255)*wd);
        return 0xff000000|r<<16|g<<8|blue;
    }
}
