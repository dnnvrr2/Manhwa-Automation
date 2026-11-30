package com.alightcreative.engine.model.scene.serializer;

import com.alightcreative.engine.model.animation.Keyable;
import com.alightcreative.engine.model.animation.KeyableTransform;
import com.alightcreative.engine.model.animation.Keyframe;
import com.alightcreative.engine.model.effects.VisualEffect;
import com.alightcreative.engine.model.elements.*;
import com.alightcreative.engine.model.media.MediaItem;
import com.alightcreative.engine.model.scene.Scene;
import com.alightcreative.engine.model.scene.SceneXml;

import java.util.Map;

/**
 * Clean-room serializer for Alight Motion scene XML files.
 * Reconstructed from {@code SceneKt} and {@code SceneElementKt.serializeCommonAttributes} contracts.
 */
public class SceneXmlSerializer {

    public String serialize(Scene scene) {
        StringBuilder sb = new StringBuilder();
        sb.append("<?xml version='1.0' encoding='UTF-8' ?>\n");
        sb.append("<scene");
        attr(sb, "title", scene.getTitle());
        attr(sb, "width", String.valueOf(scene.getWidth()));
        attr(sb, "height", String.valueOf(scene.getHeight()));
        attr(sb, "exportWidth", String.valueOf(scene.getExportWidth()));
        attr(sb, "exportHeight", String.valueOf(scene.getExportHeight()));
        attr(sb, "precompose", scene.getPrecompose());
        attr(sb, "bgcolor", scene.getBgcolor());
        attr(sb, "totalTime", String.valueOf(scene.getTotalTime()));
        attr(sb, "fps", String.valueOf(scene.getFps()));
        attr(sb, "modifiedTime", String.valueOf(scene.getModifiedTime()));
        attr(sb, "amver", String.valueOf(scene.getAmver()));
        attr(sb, "ffver", String.valueOf(scene.getFfver()));
        attr(sb, "am", scene.getAm());
        attr(sb, "amplatform", scene.getAmplatform());
        attr(sb, "retime", scene.getRetime());
        attr(sb, "retimeAdaptFPS", String.valueOf(scene.isRetimeAdaptFPS()));
        sb.append(">\n");

        for (MediaItem media : scene.getMediaItems()) {
            sb.append("  <media");
            attr(sb, "uri", media.getUri());
            if (media.getFilename() != null && !media.getFilename().isEmpty()) attr(sb, "filename", media.getFilename());
            if (media.getTitle() != null && !media.getTitle().isEmpty()) attr(sb, "title", media.getTitle());
            attr(sb, "type", media.getType());
            attr(sb, "size", String.valueOf(media.getSize()));
            if (media.getSig() != null) attr(sb, "sig", media.getSig());
            sb.append(" />\n");
        }

        for (Long bm : scene.getBookmarks()) {
            sb.append("  <bookmark");
            attr(sb, "t", String.valueOf(bm));
            sb.append(" />\n");
        }

        for (SceneElement element : scene.getElements()) {
            serializeElement(sb, element, "  ");
        }

        sb.append("</scene>\n");
        String modeled=sb.toString();
        return scene.getOriginalXml()==null ? modeled : SceneXml.merge(scene.getOriginalXml(),scene.getModeledXmlBaseline(),modeled);
    }

    private void serializeElement(StringBuilder sb, SceneElement elem, String indent) {
        int offset=sb.length();
        sb.append(indent).append("<").append(elem.getTag());
        attr(sb, "id", String.valueOf(elem.getId()));
        if (!elem.getLabel().isEmpty()) attr(sb, "label", elem.getLabel());
        attr(sb, "startTime", String.valueOf(elem.getStartTime()));
        attr(sb, "endTime", String.valueOf(elem.getEndTime()));
        if (elem.isHidden()) attr(sb, "hidden", "true");
        if (elem.isClippingMask()) attr(sb, "clippingMask", "true");
        if (elem.getCapabilities().hasFillType) attr(sb, "fillType", elem.getFillType());
        attr(sb, "mediaFillMode", elem.getMediaFillMode());
        if (!"normal".equals(elem.getBlendingMode())) attr(sb, "blending", elem.getBlendingMode());
        if (elem.getParent() != null) attr(sb, "parent", String.valueOf(elem.getParent()));
        if (elem.getFillImage() != null) attr(sb, "fillImage", elem.getFillImage());
        if (elem.getFillVideo() != null) attr(sb, "fillVideo", elem.getFillVideo());
        if (elem.getSrc() != null) attr(sb, "src", elem.getSrc());
        if (elem.getInTime() != 0) attr(sb, "inTime", String.valueOf(elem.getInTime()));
        if (elem.getOutTime() != Integer.MAX_VALUE) attr(sb, "outTime", String.valueOf(elem.getOutTime()));
        if (elem.isLoop()) attr(sb, "loop", "true");
        if (elem.getSpeed() != 1.0f) attr(sb, "speed", Float.toString(elem.getSpeed()));
        if (elem.getTemplatePPId() != null) attr(sb, "templatePPId", elem.getTemplatePPId());
        if (elem.getPresetId() != null) attr(sb, "presetId", elem.getPresetId());

        if (elem instanceof ShapeElement) {
            ShapeElement shape = (ShapeElement) elem;
            if (shape.getShapeType() != null) attr(sb, "s", shape.getShapeType());
        } else if (elem instanceof TextElement) {
            TextElement text = (TextElement) elem;
            attr(sb, "size", Float.toString(text.getFontSize()));
            if (text.getFont() != null) attr(sb, "font", text.getFont());
            if (text.getWrapWidth() > 0) attr(sb, "wrapWidth", Float.toString(text.getWrapWidth()));
            if (!"left".equals(text.getAlign())) attr(sb, "align", text.getAlign());
        } else if (elem instanceof CameraElement) {
            CameraElement cam = (CameraElement) elem;
            if (cam.getCameraType() != null) attr(sb, "type", cam.getCameraType());
            attr(sb, "fov", numbers(cam.getFov()));
            if (!cam.isEnabled()) attr(sb, "enabled", "false");
        } else if (elem instanceof EmbedSceneElement) {
            EmbedSceneElement embed = (EmbedSceneElement) elem;
            if (embed.getLink() != null) attr(sb, "link", embed.getLink());
        }

        sb.append(">\n");

        // Serialize transform
        if (elem.getCapabilities().hasTransform) {
            serializeTransform(sb, elem.getTransform(), indent + "  ");
        }

        // Shape/Text fill color & content/path
        if (elem instanceof ShapeElement) {
            ShapeElement shape = (ShapeElement) elem;
            serializeStringKeyable(sb, "fillColor", shape.getFillColor(), indent + "  ");
            GradientFill gradient=shape.getGradient();
            if (gradient!=null) {
                sb.append(indent).append("  <gradient");
                attr(sb,"type",gradient.getType());
                attr(sb,"startColor",gradient.getStartColor()); attr(sb,"endColor",gradient.getEndColor());
                attr(sb,"start",numbers(gradient.getStart())); attr(sb,"end",numbers(gradient.getEnd()));
                sb.append(" />\n");
            }
            for (ShapeStroke stroke:shape.getStrokes()) {
                sb.append(indent).append("  <path-stroke");
                attr(sb,"direction",stroke.getDirection()); attr(sb,"end-size",numbers(stroke.getEndSize()));
                sb.append(">\n");
                serializeStringKeyable(sb,"color",stroke.getColor(),indent+"    ");
                serializeFloatKeyable(sb,"size",stroke.getSize(),indent+"    ");
                sb.append(indent).append("  </path-stroke>\n");
            }
            if (shape.getSvgPath() != null && !shape.getSvgPath().isEmpty()) {
                sb.append(indent).append("  <path");
                attr(sb, "d", shape.getSvgPath());
                sb.append(" />\n");
            }
        } else if (elem instanceof TextElement) {
            TextElement text = (TextElement) elem;
            serializeStringKeyable(sb, "fillColor", text.getFillColor(), indent + "  ");
            if (text.getContent() != null && !text.getContent().isEmpty()) {
                sb.append(indent).append("  <content>").append(escapeXml(text.getContent())).append("</content>\n");
            }
        } else if (elem instanceof AudioElement) {
            AudioElement audio = (AudioElement) elem;
            serializeFloatKeyable(sb, "gain", audio.getGain(), indent + "  ");
        } else if (elem instanceof CameraElement) {
            CameraElement cam = (CameraElement) elem;
            if (cam.isFocusBlurEnabled() || cam.getFocusBlurStrength() != 0f) {
                sb.append(indent).append("  <focus-blur");
                attr(sb, "enabled", String.valueOf(cam.isFocusBlurEnabled()));
                attr(sb, "strength", numbers(cam.getFocusBlurStrength()));
                attr(sb, "distance", numbers(cam.getFocusBlurDistance()));
                sb.append(" />\n");
            }
            if (cam.isFogEnabled()) {
                sb.append(indent).append("  <fog");
                attr(sb, "enabled", "true");
                attr(sb, "color", cam.getFogColor());
                attr(sb, "near-z", numbers(cam.getFogNearZ()));
                attr(sb, "far-z", numbers(cam.getFogFarZ()));
                sb.append(" />\n");
            }
        } else if (elem instanceof EmbedSceneElement) {
            EmbedSceneElement embed = (EmbedSceneElement) elem;
            if (embed.getEmbeddedScene() != null) {
                serializeEmbeddedScene(sb, embed.getEmbeddedScene(), indent + "  ");
            }
        }

        // Serialize dynamic properties
        for (ElementProperty prop : elem.getProperties().values()) {
            serializeProperty(sb, prop, indent + "  ");
        }

        // Serialize effects
        for (VisualEffect effect : elem.getEffects()) {
            serializeEffect(sb, effect, indent + "  ");
        }

        sb.append(indent).append("</").append(elem.getTag()).append(">\n");
        if (elem.getOriginalXml()!=null) {
            String preserved=SceneXml.merge(elem.getOriginalXml(),elem.getModeledXmlBaseline(),sb.substring(offset));
            sb.replace(offset,sb.length(),preserved);
        }
    }

    public String serializeElementXml(SceneElement element) {
        StringBuilder sb=new StringBuilder(); serializeElement(sb,element,""); return sb.toString();
    }

    private void serializeEmbeddedScene(StringBuilder sb, Scene scene, String indent) {
        String xml=serialize(scene).replaceFirst("^<\\?xml[^?]*\\?>\\s*", "");
        sb.append(indent).append(xml).append('\n');
    }

    private String numbers(float... values) {
        StringBuilder result=new StringBuilder();
        for (float value:values) {
            if (!Float.isFinite(value)) throw new IllegalArgumentException("Non-finite scene value");
            if (result.length()>0) result.append(',');
            result.append(Float.toString(value));
        }
        return result.toString();
    }

    private void serializeEffect(StringBuilder sb, VisualEffect effect, String indent) {
        sb.append(indent).append("<effect");
        attr(sb, "id", effect.getId());
        if(effect.isHidden()) attr(sb,"hidden","true");
        if (effect.isLocallyApplied()) attr(sb, "locallyApplied", "true");
        sb.append(">\n");
        for (ElementProperty prop : effect.getProperties().values()) {
            serializeProperty(sb, prop, indent + "  ");
        }
        for (Map.Entry<String, Keyable<Float>> entry : effect.getAnimatedFloatProperties().entrySet()) {
            if (!effect.getProperties().containsKey(entry.getKey())) {
                serializeFloatKeyable(sb, entry.getKey(), entry.getValue(), indent + "  ");
            }
        }
        sb.append(indent).append("</effect>\n");
    }

    private void serializeProperty(StringBuilder sb, ElementProperty prop, String indent) {
        if (!prop.isKeyed()) {
            sb.append(indent).append("<property");
            attr(sb, "name", prop.getName());
            attr(sb, "type", prop.getType());
            if (prop.getValue() != null) {
                attr(sb, "value", prop.getValue());
            }
            sb.append(" />\n");
        } else {
            sb.append(indent).append("<property");
            attr(sb, "name", prop.getName());
            attr(sb, "type", prop.getType());
            sb.append(">\n");

            Keyable<?> keyable = prop.getKeyable();
            for (Keyframe<?> kf : keyable.getKeyframes()) {
                sb.append(indent).append("  <kf");
                attr(sb, "t", numbers(kf.getTime()));
                Object val = kf.getValue();
                if (val instanceof float[]) {
                    float[] arr = (float[]) val;
                    if (arr.length == 4) {
                        attr(sb, "v", numbers(arr[0], arr[1], arr[2], arr[3]));
                    } else if (arr.length == 2) {
                        attr(sb, "v", numbers(arr[0], arr[1]));
                    } else if (arr.length >= 3) {
                        attr(sb, "v", numbers(arr[0], arr[1], arr[2]));
                    }
                } else if (val instanceof Float || val instanceof Double) {
                    attr(sb, "v", numbers(((Number) val).floatValue()));
                } else if (val != null) {
                    attr(sb, "v", val.toString());
                }
                if (kf.getEasing() != null && !kf.getEasing().isLinear()) {
                    attr(sb, "e", kf.getEasing().toXmlValue());
                }
                sb.append(" />\n");
            }

            sb.append(indent).append("</property>\n");
        }
    }

    private void serializeTransform(StringBuilder sb, KeyableTransform transform, String indent) {
        sb.append(indent).append("<transform");
        if (!transform.isLockAspectRatio()) attr(sb, "lockAspectRatio", "false");
        if (transform.getOrientation() != 0.0f) attr(sb, "orientation", numbers(transform.getOrientation()));
        if (transform.getSize() != 1.0f) attr(sb, "size", numbers(transform.getSize()));
        sb.append(">\n");

        if (transform.getLocation().isKeyed()) {
            serializeVec3Keyable(sb, "location", transform.getLocation(), indent + "  ");
        } else if (hasNonZeroVec3(transform.getLocation().getValue())) {
            float[] v = transform.getLocation().getValue();
            sb.append(indent).append("  <location");
            attr(sb, "value", numbers(v[0], v[1], v.length > 2 ? v[2] : 0f));
            sb.append(" />\n");
        }

        if (transform.getPivot().isKeyed()) {
            serializeVec2Keyable(sb, "pivot", transform.getPivot(), indent + "  ");
        } else if (hasNonZeroVec2(transform.getPivot().getValue())) {
            float[] piv = transform.getPivot().getValue();
            sb.append(indent).append("  <pivot");
            attr(sb, "value", numbers(piv[0], piv[1]));
            sb.append(" />\n");
        }

        if (transform.getScale().isKeyed()) {
            serializeVec2Keyable(sb, "scale", transform.getScale(), indent + "  ");
        } else if (hasNonOneVec2(transform.getScale().getValue())) {
            float[] sc = transform.getScale().getValue();
            sb.append(indent).append("  <scale");
            attr(sb, "value", numbers(sc[0], sc[1]));
            sb.append(" />\n");
        }

        if (transform.getSkew().isKeyed()) {
            serializeVec2Keyable(sb, "skew", transform.getSkew(), indent + "  ");
        } else if (hasNonZeroVec2(transform.getSkew().getValue())) {
            float[] sk = transform.getSkew().getValue();
            sb.append(indent).append("  <skew");
            attr(sb, "value", numbers(sk[0], sk[1]));
            sb.append(" />\n");
        }

        if (transform.getRotation().isKeyed()) {
            serializeFloatKeyable(sb, "rotation", transform.getRotation(), indent + "  ");
        } else if (Math.abs(transform.getRotation().getValue()) > 0.000001f) {
            sb.append(indent).append("  <rotation");
            attr(sb, "value", numbers(transform.getRotation().getValue()));
            sb.append(" />\n");
        }

        if (transform.getOpacity().isKeyed()) {
            serializeFloatKeyable(sb, "opacity", transform.getOpacity(), indent + "  ");
        } else if (Math.abs(transform.getOpacity().getValue() - 1.0f) > 0.000001f) {
            sb.append(indent).append("  <opacity");
            attr(sb, "value", numbers(transform.getOpacity().getValue()));
            sb.append(" />\n");
        }

        sb.append(indent).append("</transform>\n");
    }

    private boolean hasNonZeroVec2(float[] v) {
        if (v == null) return false;
        return Math.abs(v[0]) > 0.000001f || Math.abs(v[1]) > 0.000001f;
    }

    private boolean hasNonOneVec2(float[] v) {
        if (v == null) return false;
        return Math.abs(v[0] - 1.0f) > 0.000001f || Math.abs(v[1] - 1.0f) > 0.000001f;
    }

    private boolean hasNonZeroVec3(float[] v) {
        if (v == null) return false;
        for (float f : v) {
            if (Math.abs(f) > 0.000001f) return true;
        }
        return false;
    }

    private void serializeVec3Keyable(StringBuilder sb, String tag, Keyable<float[]> keyable, String indent) {
        sb.append(indent).append("<").append(tag).append(">\n");
        for (Keyframe<float[]> kf : keyable.getKeyframes()) {
            sb.append(indent).append("  <kf");
            attr(sb, "t", numbers(kf.getTime()));
            float[] v = kf.getValue();
            attr(sb, "v", numbers(v[0], v[1], v.length > 2 ? v[2] : 0f));
            if (kf.getEasing() != null && !kf.getEasing().isLinear()) {
                attr(sb, "e", kf.getEasing().toXmlValue());
            }
            sb.append(" />\n");
        }
        sb.append(indent).append("</").append(tag).append(">\n");
    }

    private void serializeVec2Keyable(StringBuilder sb, String tag, Keyable<float[]> keyable, String indent) {
        sb.append(indent).append("<").append(tag).append(">\n");
        for (Keyframe<float[]> kf : keyable.getKeyframes()) {
            sb.append(indent).append("  <kf");
            attr(sb, "t", numbers(kf.getTime()));
            float[] v = kf.getValue();
            attr(sb, "v", numbers(v[0], v[1]));
            if (kf.getEasing() != null && !kf.getEasing().isLinear()) {
                attr(sb, "e", kf.getEasing().toXmlValue());
            }
            sb.append(" />\n");
        }
        sb.append(indent).append("</").append(tag).append(">\n");
    }

    private void serializeFloatKeyable(StringBuilder sb, String tag, Keyable<Float> keyable, String indent) {
        if (!keyable.isKeyed()) {
            sb.append(indent).append("<").append(tag);
            attr(sb, "value", numbers(keyable.getValue()));
            sb.append(" />\n");
        } else {
            sb.append(indent).append("<").append(tag).append(">\n");
            for (Keyframe<Float> kf : keyable.getKeyframes()) {
                sb.append(indent).append("  <kf");
                attr(sb, "t", numbers(kf.getTime()));
                attr(sb, "v", numbers(kf.getValue()));
                if (kf.getEasing() != null && !kf.getEasing().isLinear()) {
                    attr(sb, "e", kf.getEasing().toXmlValue());
                }
                sb.append(" />\n");
            }
            sb.append(indent).append("</").append(tag).append(">\n");
        }
    }

    private void serializeStringKeyable(StringBuilder sb, String tag, Keyable<String> keyable, String indent) {
        if (!keyable.isKeyed()) {
            sb.append(indent).append("<").append(tag);
            attr(sb, "value", keyable.getValue());
            sb.append(" />\n");
        } else {
            sb.append(indent).append("<").append(tag).append(">\n");
            for (Keyframe<String> kf : keyable.getKeyframes()) {
                sb.append(indent).append("  <kf");
                attr(sb, "t", numbers(kf.getTime()));
                attr(sb, "v", kf.getValue());
                if (kf.getEasing() != null && !kf.getEasing().isLinear()) {
                    attr(sb, "e", kf.getEasing().toXmlValue());
                }
                sb.append(" />\n");
            }
            sb.append(indent).append("</").append(tag).append(">\n");
        }
    }

    private void attr(StringBuilder sb, String name, String val) {
        if (val != null) {
            sb.append(" ").append(name).append("=\"").append(escapeXml(val)).append("\"");
        }
    }

    private String escapeXml(String s) {
        return s.replace("&", "&amp;")
                .replace("\"", "&quot;")
                .replace("<", "&lt;")
                .replace(">", "&gt;");
    }
}
