package com.manhwa;

import com.alightcreative.engine.model.effects.VisualEffect;
import com.alightcreative.engine.model.elements.ElementProperty;
import com.alightcreative.engine.render.TurbulentDisplace;
import java.awt.*;
import java.awt.geom.AffineTransform;
import java.awt.image.BufferedImage;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.util.Base64;
import javax.imageio.ImageIO;

/** Persistent headless native-project adapter. stdout is binary RGB, never JSON/media IPC. */
public final class EffectWorker {
    private static void set(VisualEffect e,String name,float value) {
        e.setProperty(new ElementProperty(name,"float",Float.toString(value)));
    }
    public static void main(String[] args) throws Exception {
        ImageIO.setUseCache(false);
        BufferedReader requests=new BufferedReader(new InputStreamReader(System.in,StandardCharsets.UTF_8));
        DataOutputStream output=new DataOutputStream(new BufferedOutputStream(System.out));
        String cached=""; BufferedImage composition=null;
        for(String line;(line=requests.readLine())!=null;) {
            try {
                String[] p=line.split("\t");
                if(p.length!=7 && !(p.length==8&&p[7].equals("field"))) throw new IllegalArgumentException("Invalid frame request");
                String path=new String(Base64.getDecoder().decode(p[0]),StandardCharsets.UTF_8);
                int w=Integer.parseInt(p[1]),h=Integer.parseInt(p[2]);
                double seconds=Double.parseDouble(p[3]); float strength=Float.parseFloat(p[4]),speed=Float.parseFloat(p[5]);
                boolean enabled=p[6].equals("1");
                if(w<2||h<2||(long)w*h>33554432||!Double.isFinite(seconds)||seconds<0||!Float.isFinite(strength)||strength<0||strength>100||!Float.isFinite(speed)||speed<.1||speed>3)
                    throw new IllegalArgumentException("Invalid frame dimensions/parameters");
                if(p.length==8) {
                    SlideshowDisplace.Field field=SlideshowDisplace.field(w,h,seconds,speed);
                    output.writeInt(12+field.x.length*8);
                    output.writeInt(field.step);output.writeInt(field.columns);output.writeInt(field.rows);
                    for(int i=0;i<field.x.length;i++) { output.writeFloat(field.x[i]);output.writeFloat(field.y[i]); }
                    output.flush();continue;
                }
                String key=path+"\t"+w+"\t"+h;
                if(!key.equals(cached)) {
                    BufferedImage image=ImageIO.read(new File(path));
                    if(image==null) throw new IOException("Cannot decode panel image");
                    composition=new BufferedImage(w,h,BufferedImage.TYPE_INT_ARGB);
                    Graphics2D g=composition.createGraphics();
                    g.setColor(Color.BLACK); g.fillRect(0,0,w,h);
                    g.setRenderingHint(RenderingHints.KEY_INTERPOLATION,RenderingHints.VALUE_INTERPOLATION_BICUBIC);
                    double scale=Math.max((double)w/image.getWidth(),(double)h/image.getHeight());
                    AffineTransform fit=new AffineTransform();
                    fit.translate((w-image.getWidth()*scale)/2,(h-image.getHeight()*scale)/2); fit.scale(scale,scale);
                    g.drawImage(image,fit,null); g.dispose(); cached=key;
                }
                BufferedImage result=composition;
                if(enabled && strength>0) {
                    // The fitted composition is opaque: copying it through Lift is redundant.
                    VisualEffect turbulent=new VisualEffect("com.alightcreative.effects.turbulent_displace");
                    set(turbulent,"amount",strength/1000); set(turbulent,"scale",.4f);
                    set(turbulent,"octaves",4); set(turbulent,"lacunarity",2.02f); set(turbulent,"gain",.5f);
                    set(turbulent,"evolutionSpeed",speed); set(turbulent,"warpAmount",.25f);
                    result=Boolean.getBoolean("manhwa.effects.reference")
                        ? TurbulentDisplace.apply(turbulent,composition,0,seconds,new AffineTransform(),new float[]{w/2f,h/2f})
                        : SlideshowDisplace.apply(composition,seconds,strength,speed);
                }
                int[] rgb=result.getRGB(0,0,w,h,null,0,w); byte[] bytes=new byte[w*h*3];
                for(int i=0,j=0;i<rgb.length;i++) { bytes[j++]=(byte)(rgb[i]>>16);bytes[j++]=(byte)(rgb[i]>>8);bytes[j++]=(byte)rgb[i]; }
                output.writeInt(bytes.length); output.write(bytes); output.flush();
            } catch(Exception e) {
                byte[] error=(e.getClass().getSimpleName()+": "+e.getMessage()).getBytes(StandardCharsets.UTF_8);
                output.writeInt(-error.length);output.write(error);output.flush();
            }
        }
    }
}
