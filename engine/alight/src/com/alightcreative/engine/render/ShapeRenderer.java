package com.alightcreative.engine.render;

import com.alightcreative.engine.model.scene.Scene;
import com.alightcreative.engine.model.scene.SceneXml;
import com.alightcreative.engine.model.scene.serializer.SceneXmlSerializer;
import com.alightcreative.engine.model.elements.*;
import com.alightcreative.engine.model.animation.*;
import java.awt.*;
import java.awt.geom.*;
import java.awt.image.BufferedImage;
import java.util.Set;
import java.util.Map;
import org.w3c.dom.Element;

/** CPU reference renderer for basic shapes, linear fills and centered strokes. */
public final class ShapeRenderer {
    private final LocalImageAssets images;
    public ShapeRenderer() { this(null); }
    public ShapeRenderer(LocalImageAssets images) { this.images=images; }
    public void validate(Scene scene) {
        if (scene.getWidth()<=0 || scene.getHeight()<=0 || scene.getExportWidth()<=0 || scene.getExportHeight()<=0 || scene.getFps()<=0 || scene.getTotalTime()<=0) throw new IllegalArgumentException("Invalid scene dimensions, frame rate or duration");
        if ((long)scene.getExportWidth()*scene.getExportHeight()>33_177_600L) throw new IllegalArgumentException("Reference renderer supports up to 8K frames");
        if (!"freeze".equals(scene.getRetime()) || scene.isRetimeAdaptFPS()) unsupported("Scene retiming");
        try {
            Set<String> supported=Set.of("scene","shape","transform","location","rotation","scale","opacity","pivot","skew","fillColor","property","kf","bookmark","gradient","path-stroke","color","size","media","effect");
            var nodes=SceneXml.parse(new SceneXmlSerializer().serialize(scene)).getElementsByTagName("*");
            Map<String,Set<String>> children=Map.of(
                "scene",Set.of("shape","bookmark","media"),
                "shape",Set.of("transform","fillColor","property","gradient","path-stroke","effect"),
                "effect",Set.of("property"),
                "transform",Set.of("location","rotation","scale","opacity","pivot","skew"),
                "path-stroke",Set.of("color","size"));
            for (int i=0;i<nodes.getLength();i++) {
                Element node=(Element)nodes.item(i); String tag=node.getTagName();
                if (!supported.contains(tag)) unsupported(tag);
                String parent=node.getParentNode().getNodeName();
                if (!(node.getParentNode() instanceof org.w3c.dom.Document)) {
                    Set<String> keyableTags=Set.of("location","rotation","scale","opacity","pivot","skew","fillColor","property","color","size");
                    Set<String> allowed=children.getOrDefault(parent,keyableTags.contains(parent)?Set.of("kf"):Set.of());
                    if (!allowed.contains(tag)) unsupported(parent+"/"+tag);
                }
                if (Set.of("gradient","path-stroke","kf","color","size").contains(tag)) {
                    Set<String> attrs="gradient".equals(tag)?Set.of("type","startColor","endColor","start","end"):
                        "path-stroke".equals(tag)?Set.of("direction","end-size"):"kf".equals(tag)?Set.of("t","v","e"):Set.of("value");
                    for (int j=0;j<node.getAttributes().getLength();j++) if (!attrs.contains(node.getAttributes().item(j).getNodeName())) unsupported(tag+" attribute "+node.getAttributes().item(j).getNodeName());
                }
                if ("shape".equals(tag) && node.getElementsByTagName("gradient").getLength()>1) unsupported("Multiple gradient fills");
                if ("kf".equals(tag) && !Float.isFinite(Float.parseFloat(node.getAttribute("t")))) throw new IllegalArgumentException("Invalid keyframe time");
                if ("size".equals(tag) && node.hasAttribute("value")) validateWidth(Float.parseFloat(node.getAttribute("value")));
                if ("kf".equals(tag) && "size".equals(parent)) validateWidth(Float.parseFloat(node.getAttribute("v")));
                if ("path-stroke".equals(tag) && node.hasAttribute("end-size") && !Float.isFinite(Float.parseFloat(node.getAttribute("end-size")))) throw new IllegalArgumentException("Invalid stroke end-size");
            }
        } catch (UnsupportedOperationException e) { throw e; }
        catch (Exception e) { throw new IllegalArgumentException("Invalid retained XML",e); }
        for (SceneElement e:scene.getElements()) {
            if (!(e instanceof ShapeElement)) unsupported(e.getTag());
            ShapeElement s=(ShapeElement)e;
            if (!Set.of(".roundrect",".rect",".circle").contains(s.getShapeType())) unsupported("Shape "+s.getShapeType());
            if (s.getSvgPath()!=null || s.getPath()!=null) unsupported("Custom paths");
            if (e.getParent()!=null || e.isClippingMask() || !"normal".equals(e.getBlendingMode()) || !Set.of("color","gradient","none","media").contains(e.getFillType())) unsupported("Parents, masks or blending");
            for(var effect:e.getEffects()) EffectPipeline.validate(effect);
            if (e.getFillVideo()!=null && !e.getFillVideo().isBlank()) unsupported("Video fills");
            if ("media".equals(e.getFillType())) {
                if (images==null) throw new IllegalArgumentException("Select a local image asset folder");
                if (!Set.of("fill","fit","stretch").contains(e.getMediaFillMode())) unsupported("Image fit mode "+e.getMediaFillMode());
                images.load(scene,e.getFillImage());
            }
            validateColors(s.getFillColor());
            if (s.getGradient()!=null) {
                GradientFill gradient=s.getGradient();
                if (!"linear".equals(gradient.getType())) unsupported("Gradient type "+gradient.getType());
                SceneColors.parse(gradient.getStartColor()); SceneColors.parse(gradient.getEndColor());
                for (float[] point:new float[][]{gradient.getStart(),gradient.getEnd()}) if (point.length!=2 || !Float.isFinite(point[0]) || !Float.isFinite(point[1])) throw new IllegalArgumentException("Invalid gradient coordinates");
                if (java.util.Arrays.equals(gradient.getStart(),gradient.getEnd())) throw new IllegalArgumentException("Gradient endpoints must differ");
            }
            if ("gradient".equals(e.getFillType()) && s.getGradient()==null) throw new IllegalArgumentException("Missing gradient fill");
            for (ShapeStroke stroke:s.getStrokes()) {
                if (!"centered".equals(stroke.getDirection()) || (stroke.getEndSize()!=1 && stroke.getEndSize()!=1.5f)) unsupported("Stroke direction or end-size style");
                validateColors(stroke.getColor());
                validateWidth(stroke.getSize().getValue());
                for (Keyframe<Float> key:stroke.getSize().getKeyframes()) validateWidth(key.getValue());
            }
            var t=e.getTransform();
            if (t.getSkew().isAnimated() || t.getSkew().getValue()[0]!=0 || t.getSkew().getValue()[1]!=0 || t.getOrientation()!=0 || t.getSize()!=1) unsupported("Skew or 3D transforms");
            if (e.getEndTime()<=e.getStartTime()) throw new IllegalArgumentException("Invalid element duration");
            for (var p:e.getProperties().values()) if (!Set.of("size","cornerRadius").contains(p.getName()) || p.isKeyed()) unsupported("Property "+p.getName());
        }
    }

    private static void unsupported(String feature) { throw new UnsupportedOperationException(feature+" is not supported by the reference renderer"); }
    private static void validateWidth(float width) { if (!Float.isFinite(width) || width<0) throw new IllegalArgumentException("Invalid stroke width"); }
    private static void validateColors(Keyable<String> colors) {
        SceneColors.parse(colors.getValue());
        for (Keyframe<String> key:colors.getKeyframes()) SceneColors.parse(key.getValue());
    }

    public BufferedImage render(Scene scene, int frame) {
        validate(scene);
        return renderValidated(scene,frame);
    }

    /** Own a validated snapshot for repeated preview frames without per-frame XML IO. */
    public PreparedScene prepare(Scene source) {
        try {
            Scene snapshot=new com.alightcreative.engine.model.scene.parser.SceneXmlParser().parse(new SceneXmlSerializer().serialize(source));
            validate(snapshot);return new PreparedScene(snapshot);
        } catch(RuntimeException e) { throw e; }
        catch(Exception e) { throw new IllegalArgumentException("Unable to prepare scene",e); }
    }
    public final class PreparedScene {
        private final Scene snapshot;
        private PreparedScene(Scene snapshot) { this.snapshot=snapshot; }
        public BufferedImage render(int frame) { return renderValidated(snapshot,frame); }
    }
    private BufferedImage renderValidated(Scene scene,int frame) {
        int fphs=Math.multiplyExact(scene.getFps(),100);
        int time=ExportTransformSampler.frameStartMs(frame,fphs);
        BufferedImage image=new BufferedImage(scene.getExportWidth(),scene.getExportHeight(),BufferedImage.TYPE_INT_RGB);
        Graphics2D g=image.createGraphics();
        try {
            g.setColor(SceneColors.parse(scene.getBgcolor())); g.fillRect(0,0,image.getWidth(),image.getHeight());
            g.scale(image.getWidth()/(double)scene.getWidth(),image.getHeight()/(double)scene.getHeight());
            g.setRenderingHint(RenderingHints.KEY_ANTIALIASING,RenderingHints.VALUE_ANTIALIAS_ON);
            for (SceneElement element:scene.getElements()) {
                if (element.isHidden() || time<element.getStartTime() || time>=element.getEndTime()) continue;
                ShapeElement s=(ShapeElement)element;
                int start=s.getStartTime(), end=s.getEndTime(); var t=s.getTransform();
                float[] location=ExportTransformSampler.location(t,frame,fphs,start,end);
                if (location[2]!=0) unsupported("Z translation");
                float[] scale=ExportTransformSampler.scale(t,frame,fphs,start,end);
                float u=FrameTimingHelper.fractionalTime(time,start,end);
                float[] pivot=t.getPivot().sample(u,Keyable.VEC2_INTERPOLATOR);
                float[] half=s.getProperties().containsKey("size")?s.getProperties().get("size").asVec2(new float[]{Float.NaN,Float.NaN}):new float[]{100,100};
                if (!Float.isFinite(half[0]) || !Float.isFinite(half[1]) || half[0]<0 || half[1]<0) throw new IllegalArgumentException("Invalid shape size");
                float radius=s.getProperties().containsKey("cornerRadius")?s.getProperties().get("cornerRadius").asFloat(Float.NaN):25;
                if (!Float.isFinite(radius) || radius<0) throw new IllegalArgumentException("Invalid corner radius");
                Shape shape=BasicShapePaths.create(s.getShapeType(),half[0],half[1],radius);
                boolean rasterEffects=s.getEffects().stream().anyMatch(effect->!effect.isHidden());
                BufferedImage effectLayer=rasterEffects?new BufferedImage(image.getWidth(),image.getHeight(),BufferedImage.TYPE_INT_ARGB):null;
                Graphics2D layer=rasterEffects?effectLayer.createGraphics():(Graphics2D)g.create();
                if(rasterEffects) { layer.setTransform(g.getTransform()); layer.setRenderingHints(g.getRenderingHints()); }
                float opacity=ExportTransformSampler.opacity(t,frame,fphs,start,end);
                opacity=Math.max(0,Math.min(1,opacity));
                try {
                    layer.translate(location[0],location[1]);
                    layer.rotate(Math.toRadians(ExportTransformSampler.rotation(t,frame,fphs,start,end)));
                    layer.scale(scale[0],scale[1]); layer.translate(-pivot[0],-pivot[1]);
                    layer.setComposite(AlphaComposite.getInstance(AlphaComposite.SRC_OVER,rasterEffects?1:opacity));
                    if ("gradient".equals(s.getFillType())) {
                        GradientFill gradient=s.getGradient();
                        float[] a=gradient.getStart(), b=gradient.getEnd();
                        Point2D startPoint=new Point2D.Float(-half[0]+2*half[0]*a[0],-half[1]+2*half[1]*a[1]);
                        Point2D endPoint=new Point2D.Float(-half[0]+2*half[0]*b[0],-half[1]+2*half[1]*b[1]);
                        layer.setPaint(new LinearGradientPaint(startPoint,endPoint,new float[]{0,1},new Color[]{SceneColors.parse(gradient.getStartColor()),SceneColors.parse(gradient.getEndColor())}));
                        layer.fill(shape);
                    } else if ("color".equals(s.getFillType())) {
                        layer.setColor(SceneColors.sample(s.getFillColor(),u)); layer.fill(shape);
                    } else if ("media".equals(s.getFillType())) {
                        BufferedImage asset=images.load(scene,s.getFillImage());
                        double sx=2*half[0]/asset.getWidth(),sy=2*half[1]/asset.getHeight();
                        if ("fill".equals(s.getMediaFillMode())) sx=sy=Math.max(sx,sy);
                        else if ("fit".equals(s.getMediaFillMode())) sx=sy=Math.min(sx,sy);
                        Graphics2D clipped=(Graphics2D)layer.create();
                        try {
                            clipped.clip(shape);
                            clipped.setRenderingHint(RenderingHints.KEY_INTERPOLATION,RenderingHints.VALUE_INTERPOLATION_BILINEAR);
                            AffineTransform placement=new AffineTransform();
                            placement.translate(-asset.getWidth()*sx/2,-asset.getHeight()*sy/2); placement.scale(sx,sy);
                            clipped.drawImage(asset,placement,null);
                        } finally { clipped.dispose(); }
                    }
                    for (ShapeStroke stroke:s.getStrokes()) {
                        float width=stroke.getSize().sample(u,Keyable.FLOAT_INTERPOLATOR);
                        validateWidth(width);
                        if (width==0) continue;
                        layer.setColor(SceneColors.sample(stroke.getColor(),u));
                        layer.setRenderingHint(RenderingHints.KEY_STROKE_CONTROL,RenderingHints.VALUE_STROKE_PURE);
                        layer.setStroke(new BasicStroke(width,BasicStroke.CAP_BUTT,BasicStroke.JOIN_BEVEL));
                        layer.draw(shape);
                    }
                    if(rasterEffects) {
                        AffineTransform localToPixels=layer.getTransform();
                        BufferedImage processed=EffectPipeline.apply(s.getEffects(),effectLayer,image,u,time/1000.0,localToPixels,half);
                        Graphics2D finalLayer=image.createGraphics();
                        try { finalLayer.setComposite(AlphaComposite.getInstance(AlphaComposite.SRC_OVER,opacity));finalLayer.drawImage(processed,0,0,null); }
                        finally { finalLayer.dispose(); }
                    }
                } finally { layer.dispose(); }
            }
        } finally { g.dispose(); }
        return image;
    }

}
