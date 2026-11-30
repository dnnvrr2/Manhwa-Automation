package com.alightcreative.engine.model.scene.parser;

import com.alightcreative.engine.model.animation.Easing;
import com.alightcreative.engine.model.animation.Keyable;
import com.alightcreative.engine.model.animation.KeyableTransform;
import com.alightcreative.engine.model.animation.Keyframe;
import com.alightcreative.engine.model.effects.VisualEffect;
import com.alightcreative.engine.model.elements.*;
import com.alightcreative.engine.model.media.MediaItem;
import com.alightcreative.engine.model.scene.Scene;
import com.alightcreative.engine.model.scene.SceneXml;
import com.alightcreative.engine.model.scene.serializer.SceneXmlSerializer;
import org.w3c.dom.Document;
import org.w3c.dom.Element;
import org.w3c.dom.Node;
import org.w3c.dom.NodeList;

import javax.xml.parsers.DocumentBuilder;
import java.io.ByteArrayInputStream;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;

/**
 * Clean-room parser for Alight Motion scene XML files.
 * Reconstructed from {@code SceneKt} and {@code SceneElementKt} deserialization contracts.
 */
public class SceneXmlParser {

    public Scene parse(InputStream inputStream) throws Exception {
        DocumentBuilder builder = SceneXml.newBuilder();
        Document doc = builder.parse(inputStream);
        doc.getDocumentElement().normalize();
        return parseScene(doc.getDocumentElement());
    }

    public Scene parse(String xmlContent) throws Exception {
        return parse(new ByteArrayInputStream(xmlContent.getBytes(StandardCharsets.UTF_8)));
    }

    public Scene parseScene(Element sceneElem) {
        if (!"scene".equals(sceneElem.getTagName())) throw new IllegalArgumentException("Expected a scene root");
        Scene scene = new Scene();

        if (sceneElem.hasAttribute("title")) scene.setTitle(sceneElem.getAttribute("title"));
        if (sceneElem.hasAttribute("width")) scene.setWidth(parseInt(sceneElem.getAttribute("width"), 1280));
        if (sceneElem.hasAttribute("height")) scene.setHeight(parseInt(sceneElem.getAttribute("height"), 720));
        scene.setExportWidth(scene.getWidth());
        scene.setExportHeight(scene.getHeight());
        if (sceneElem.hasAttribute("exportWidth")) scene.setExportWidth(parseInt(sceneElem.getAttribute("exportWidth"), scene.getWidth()));
        if (sceneElem.hasAttribute("exportHeight")) scene.setExportHeight(parseInt(sceneElem.getAttribute("exportHeight"), scene.getHeight()));
        if (sceneElem.hasAttribute("precompose")) scene.setPrecompose(sceneElem.getAttribute("precompose"));
        if (sceneElem.hasAttribute("bgcolor")) scene.setBgcolor(sceneElem.getAttribute("bgcolor"));
        if (sceneElem.hasAttribute("totalTime")) scene.setTotalTime(parseInt(sceneElem.getAttribute("totalTime"), 600));
        if (sceneElem.hasAttribute("fps")) scene.setFps(parseInt(sceneElem.getAttribute("fps"), 30));
        if (sceneElem.hasAttribute("modifiedTime")) scene.setModifiedTime(parseLong(sceneElem.getAttribute("modifiedTime"), 0L));
        if (sceneElem.hasAttribute("amver")) scene.setAmver(parseInt(sceneElem.getAttribute("amver"), 1028417));
        if (sceneElem.hasAttribute("ffver")) scene.setFfver(parseInt(sceneElem.getAttribute("ffver"), 106));
        if (sceneElem.hasAttribute("am")) scene.setAm(sceneElem.getAttribute("am"));
        if (sceneElem.hasAttribute("amplatform")) scene.setAmplatform(sceneElem.getAttribute("amplatform"));
        if (sceneElem.hasAttribute("retime")) scene.setRetime(sceneElem.getAttribute("retime"));
        if (sceneElem.hasAttribute("retimeAdaptFPS")) scene.setRetimeAdaptFPS(Boolean.parseBoolean(sceneElem.getAttribute("retimeAdaptFPS")));

        NodeList children = sceneElem.getChildNodes();
        for (int i = 0; i < children.getLength(); i++) {
            Node node = children.item(i);
            if (node.getNodeType() == Node.ELEMENT_NODE) {
                Element childElem = (Element) node;
                if ("media".equals(childElem.getTagName())) {
                    scene.addMediaItem(parseMediaItem(childElem));
                } else if ("bookmark".equals(childElem.getTagName())) {
                    scene.addBookmark(parseLong(childElem.getAttribute("t"), 0L));
                } else {
                    SceneElement element = parseElement(childElem);
                    if (element != null) {
                        scene.addElement(element);
                    }
                }
            }
        }

        scene.retainXml(SceneXml.write(sceneElem), new SceneXmlSerializer().serialize(scene));
        return scene;
    }

    private SceneElement parseElement(Element elem) {
        String tag = elem.getTagName();
        long id = parseLong(elem.getAttribute("id"), 0L);
        int startTime = parseInt(elem.getAttribute("startTime"), 0);
        int endTime = parseInt(elem.getAttribute("endTime"), 0);

        SceneElement sceneElement;
        switch (tag) {
            case ShapeElement.TAG:
                ShapeElement shape = new ShapeElement(id, startTime, endTime);
                if (elem.hasAttribute("s")) shape.setShapeType(elem.getAttribute("s"));
                sceneElement = shape;
                break;
            case TextElement.TAG:
                TextElement text = new TextElement(id, startTime, endTime);
                if (elem.hasAttribute("size")) text.setFontSize(parseFloat(elem.getAttribute("size"), 32f));
                if (elem.hasAttribute("font")) text.setFont(elem.getAttribute("font"));
                if (elem.hasAttribute("wrapWidth")) text.setWrapWidth(parseFloat(elem.getAttribute("wrapWidth"), 0f));
                if (elem.hasAttribute("align")) text.setAlign(elem.getAttribute("align"));
                sceneElement = text;
                break;
            case CameraElement.TAG:
                CameraElement camera = new CameraElement(id, startTime, endTime);
                if (elem.hasAttribute("type")) camera.setCameraType(elem.getAttribute("type"));
                if (elem.hasAttribute("fov")) camera.setFov(parseFloat(elem.getAttribute("fov"), 45f));
                if (elem.hasAttribute("enabled")) camera.setEnabled(Boolean.parseBoolean(elem.getAttribute("enabled")));
                sceneElement = camera;
                break;
            case AudioElement.TAG:
                sceneElement = new AudioElement(id, startTime, endTime);
                break;
            case DrawingElement.TAG:
                sceneElement = new DrawingElement(id, startTime, endTime);
                break;
            case EmbedSceneElement.TAG:
                EmbedSceneElement embed = new EmbedSceneElement(id, startTime, endTime);
                if (elem.hasAttribute("link")) embed.setLink(elem.getAttribute("link"));
                sceneElement = embed;
                break;
            case NullElement.TAG:
                sceneElement = new NullElement(id, startTime, endTime);
                break;
            default:
                // Unknown/custom element tag fallback
                return null;
        }

        // Parse base attributes
        if (elem.hasAttribute("label")) sceneElement.setLabel(elem.getAttribute("label"));
        if (elem.hasAttribute("hidden")) sceneElement.setHidden(Boolean.parseBoolean(elem.getAttribute("hidden")));
        if (elem.hasAttribute("clippingMask")) sceneElement.setClippingMask(Boolean.parseBoolean(elem.getAttribute("clippingMask")));
        if (elem.hasAttribute("fillType")) sceneElement.setFillType(elem.getAttribute("fillType"));
        if (elem.hasAttribute("mediaFillMode")) sceneElement.setMediaFillMode(elem.getAttribute("mediaFillMode"));
        if (elem.hasAttribute("blending")) sceneElement.setBlendingMode(elem.getAttribute("blending"));
        if (elem.hasAttribute("fillImage")) sceneElement.setFillImage(elem.getAttribute("fillImage"));
        if (elem.hasAttribute("fillVideo")) sceneElement.setFillVideo(elem.getAttribute("fillVideo"));
        if (elem.hasAttribute("src")) sceneElement.setSrc(elem.getAttribute("src"));
        if (elem.hasAttribute("inTime")) sceneElement.setInTime(parseInt(elem.getAttribute("inTime"), 0));
        if (elem.hasAttribute("outTime")) sceneElement.setOutTime(parseInt(elem.getAttribute("outTime"), Integer.MAX_VALUE));
        if (elem.hasAttribute("loop")) sceneElement.setLoop(Boolean.parseBoolean(elem.getAttribute("loop")));
        if (elem.hasAttribute("speed")) sceneElement.setSpeed(parseFloat(elem.getAttribute("speed"), 1.0f));
        if (elem.hasAttribute("parent")) sceneElement.setParent(parseLong(elem.getAttribute("parent"), 0L));
        if (elem.hasAttribute("templatePPId")) sceneElement.setTemplatePPId(elem.getAttribute("templatePPId"));
        if (elem.hasAttribute("presetId")) sceneElement.setPresetId(elem.getAttribute("presetId"));

        // Parse child nodes
        NodeList children = elem.getChildNodes();
        for (int i = 0; i < children.getLength(); i++) {
            Node child = children.item(i);
            if (child.getNodeType() != Node.ELEMENT_NODE) continue;
            Element childElem = (Element) child;
            String childTag = childElem.getTagName();

            switch (childTag) {
                case "gradient":
                    if (sceneElement instanceof ShapeElement) {
                        GradientFill gradient=new GradientFill();
                        if (childElem.hasAttribute("type")) gradient.setType(childElem.getAttribute("type"));
                        if (childElem.hasAttribute("startColor")) gradient.setStartColor(childElem.getAttribute("startColor"));
                        if (childElem.hasAttribute("endColor")) gradient.setEndColor(childElem.getAttribute("endColor"));
                        if (childElem.hasAttribute("start")) gradient.setStart(parseVec2(childElem.getAttribute("start")));
                        if (childElem.hasAttribute("end")) gradient.setEnd(parseVec2(childElem.getAttribute("end")));
                        ((ShapeElement)sceneElement).setGradient(gradient);
                    }
                    break;
                case "path-stroke":
                    if (sceneElement instanceof ShapeElement) {
                        ShapeStroke stroke=new ShapeStroke();
                        if (childElem.hasAttribute("direction")) stroke.setDirection(childElem.getAttribute("direction"));
                        if (childElem.hasAttribute("end-size")) stroke.setEndSize(parseFloat(childElem.getAttribute("end-size"),1.5f));
                        for (Node n=childElem.getFirstChild();n!=null;n=n.getNextSibling()) if (n instanceof Element) {
                            Element setting=(Element)n;
                            if ("color".equals(setting.getTagName())) stroke.setColor(parseStringKeyable(setting,"#ff000000"));
                            else if ("size".equals(setting.getTagName())) stroke.setSize(parseFloatKeyable(setting,1));
                        }
                        ((ShapeElement)sceneElement).getStrokes().add(stroke);
                    }
                    break;
                case "transform":
                    sceneElement.setTransform(parseTransform(childElem));
                    break;
                case "property":
                    sceneElement.setProperty(parseProperty(childElem));
                    break;
                case "fillColor":
                    if (sceneElement instanceof ShapeElement) {
                        ((ShapeElement) sceneElement).setFillColor(parseStringKeyable(childElem, "#ffffffff"));
                    } else if (sceneElement instanceof TextElement) {
                        ((TextElement) sceneElement).setFillColor(parseStringKeyable(childElem, "#ffffffff"));
                    }
                    break;
                case "gain":
                    if (sceneElement instanceof AudioElement) {
                        ((AudioElement) sceneElement).setGain(parseFloatKeyable(childElem, 1.0f));
                    }
                    break;
                case "content":
                    if (sceneElement instanceof TextElement) {
                        ((TextElement) sceneElement).setContent(childElem.getTextContent());
                    }
                    break;
                case "scene":
                    if (sceneElement instanceof EmbedSceneElement) {
                        ((EmbedSceneElement) sceneElement).setEmbeddedScene(parseScene(childElem));
                    }
                    break;
                case "path":
                    if (sceneElement instanceof ShapeElement && childElem.hasAttribute("d")) {
                        ((ShapeElement) sceneElement).setSvgPath(childElem.getAttribute("d"));
                    }
                    break;
                case "effect":
                    VisualEffect effect = parseVisualEffect(childElem);
                    sceneElement.addEffect(effect);
                    break;
                case "focus-blur":
                    if (sceneElement instanceof CameraElement) {
                        CameraElement cam = (CameraElement) sceneElement;
                        if (childElem.hasAttribute("enabled")) cam.setFocusBlurEnabled(Boolean.parseBoolean(childElem.getAttribute("enabled")));
                        if (childElem.hasAttribute("strength")) cam.setFocusBlurStrength(parseFloat(childElem.getAttribute("strength"), 0f));
                        if (childElem.hasAttribute("distance")) cam.setFocusBlurDistance(parseFloat(childElem.getAttribute("distance"), 0f));
                    }
                    break;
                case "fog":
                    if (sceneElement instanceof CameraElement) {
                        CameraElement cam = (CameraElement) sceneElement;
                        if (childElem.hasAttribute("enabled")) cam.setFogEnabled(Boolean.parseBoolean(childElem.getAttribute("enabled")));
                        if (childElem.hasAttribute("color")) cam.setFogColor(childElem.getAttribute("color"));
                        if (childElem.hasAttribute("near-z")) cam.setFogNearZ(parseFloat(childElem.getAttribute("near-z"), 0f));
                        if (childElem.hasAttribute("far-z")) cam.setFogFarZ(parseFloat(childElem.getAttribute("far-z"), 1000f));
                    }
                    break;
                default:
                    break;
            }
        }

        sceneElement.retainXml(SceneXml.write(elem),new SceneXmlSerializer().serializeElementXml(sceneElement));
        return sceneElement;
    }

    private KeyableTransform parseTransform(Element transformElem) {
        KeyableTransform transform = new KeyableTransform();

        if (transformElem.hasAttribute("lockAspectRatio")) {
            transform.setLockAspectRatio(Boolean.parseBoolean(transformElem.getAttribute("lockAspectRatio")));
        }
        if (transformElem.hasAttribute("orientation")) {
            transform.setOrientation(parseFloat(transformElem.getAttribute("orientation"), 0.0f));
        }
        if (transformElem.hasAttribute("size")) {
            transform.setSize(parseFloat(transformElem.getAttribute("size"), 1.0f));
        }

        NodeList tracks = transformElem.getChildNodes();
        for (int i = 0; i < tracks.getLength(); i++) {
            Node node = tracks.item(i);
            if (node.getNodeType() != Node.ELEMENT_NODE) continue;
            Element trackElem = (Element) node;
            String trackName = trackElem.getTagName();

            switch (trackName) {
                case "location":
                    transform.setLocation(parseVec3Keyable(trackElem, new float[]{0f, 0f, 0f}));
                    break;
                case "pivot":
                    transform.setPivot(parseVec2Keyable(trackElem, new float[]{0f, 0f}));
                    break;
                case "scale":
                    transform.setScale(parseVec2Keyable(trackElem, new float[]{1f, 1f}));
                    break;
                case "skew":
                    transform.setSkew(parseVec2Keyable(trackElem, new float[]{0f, 0f}));
                    break;
                case "rotation":
                    transform.setRotation(parseFloatKeyable(trackElem, 0f));
                    break;
                case "opacity":
                    transform.setOpacity(parseFloatKeyable(trackElem, 1f));
                    break;
            }
        }

        return transform;
    }

    private Keyable<float[]> parseVec3Keyable(Element trackElem, float[] defaultVal) {
        if (trackElem.hasAttribute("value")) {
            return new Keyable<>(parseVec3(trackElem.getAttribute("value")));
        }
        Keyable<float[]> keyable = new Keyable<>(defaultVal);
        NodeList kfNodes = trackElem.getElementsByTagName("kf");
        for (int i = 0; i < kfNodes.getLength(); i++) {
            Element kf = (Element) kfNodes.item(i);
            float t = parseFloat(kf.getAttribute("t"), 0f);
            float[] v = parseVec3(kf.getAttribute("v"));
            Easing easing = kf.hasAttribute("e") ? Easing.fromXmlValue(kf.getAttribute("e")) : Easing.LINEAR;
            keyable.addKeyframe(new Keyframe<>(t, v, easing));
        }
        return keyable;
    }

    private Keyable<float[]> parseVec2Keyable(Element trackElem, float[] defaultVal) {
        if (trackElem.hasAttribute("value")) {
            return new Keyable<>(parseVec2(trackElem.getAttribute("value")));
        }
        Keyable<float[]> keyable = new Keyable<>(defaultVal);
        NodeList kfNodes = trackElem.getElementsByTagName("kf");
        for (int i = 0; i < kfNodes.getLength(); i++) {
            Element kf = (Element) kfNodes.item(i);
            float t = parseFloat(kf.getAttribute("t"), 0f);
            float[] v = parseVec2(kf.getAttribute("v"));
            Easing easing = kf.hasAttribute("e") ? Easing.fromXmlValue(kf.getAttribute("e")) : Easing.LINEAR;
            keyable.addKeyframe(new Keyframe<>(t, v, easing));
        }
        return keyable;
    }

    private Keyable<Float> parseFloatKeyable(Element trackElem, float defaultVal) {
        if (trackElem.hasAttribute("value")) {
            return new Keyable<>(parseFloat(trackElem.getAttribute("value"), defaultVal));
        }
        Keyable<Float> keyable = new Keyable<>(defaultVal);
        NodeList kfNodes = trackElem.getElementsByTagName("kf");
        for (int i = 0; i < kfNodes.getLength(); i++) {
            Element kf = (Element) kfNodes.item(i);
            float t = parseFloat(kf.getAttribute("t"), 0f);
            float v = parseFloat(kf.getAttribute("v"), defaultVal);
            Easing easing = kf.hasAttribute("e") ? Easing.fromXmlValue(kf.getAttribute("e")) : Easing.LINEAR;
            keyable.addKeyframe(new Keyframe<>(t, v, easing));
        }
        return keyable;
    }

    private Keyable<String> parseStringKeyable(Element trackElem, String defaultVal) {
        if (trackElem.hasAttribute("value")) {
            return new Keyable<>(trackElem.getAttribute("value"));
        }
        Keyable<String> keyable = new Keyable<>(defaultVal);
        NodeList kfNodes = trackElem.getElementsByTagName("kf");
        for (int i = 0; i < kfNodes.getLength(); i++) {
            Element kf = (Element) kfNodes.item(i);
            float t = parseFloat(kf.getAttribute("t"), 0f);
            String v = kf.getAttribute("v");
            Easing easing = kf.hasAttribute("e") ? Easing.fromXmlValue(kf.getAttribute("e")) : Easing.LINEAR;
            keyable.addKeyframe(new Keyframe<>(t, v, easing));
        }
        return keyable;
    }

    private float[] parseVec3(String s) {
        String[] parts = s.split(",");
        return new float[]{
                Float.parseFloat(parts[0].trim()),
                Float.parseFloat(parts[1].trim()),
                Float.parseFloat(parts.length > 2 ? parts[2].trim() : "0")
        };
    }

    private float[] parseVec2(String s) {
        String[] parts = s.split(",");
        return new float[]{
                Float.parseFloat(parts[0].trim()),
                Float.parseFloat(parts[1].trim())
        };
    }

    private int parseInt(String val, int fallback) {
        try {
            return Integer.parseInt(val);
        } catch (Exception e) {
            return fallback;
        }
    }

    private long parseLong(String val, long fallback) {
        try {
            return Long.parseLong(val);
        } catch (Exception e) {
            return fallback;
        }
    }

    private float parseFloat(String val, float fallback) {
        try {
            return Float.parseFloat(val);
        } catch (Exception e) {
            return fallback;
        }
    }

    /**
     * Parses a {@code <media>} child element of {@code <scene>} into a {@link MediaItem}.
     * Wire format: {@code <media uri="..." filename="..." title="..." type="..." size="..." sig="..."/>}
     */
    private MediaItem parseMediaItem(Element elem) {
        String uri      = elem.hasAttribute("uri")      ? elem.getAttribute("uri")      : "";
        String filename = elem.hasAttribute("filename")  ? elem.getAttribute("filename") : "";
        String title    = elem.hasAttribute("title")     ? elem.getAttribute("title")    : "";
        String type     = elem.hasAttribute("type")      ? elem.getAttribute("type")     : "application/octet-stream";
        long   size     = parseLong(elem.getAttribute("size"), 0L);
        String sig      = elem.hasAttribute("sig")       ? elem.getAttribute("sig")      : null;
        return new MediaItem(uri, filename, title, type, size, sig);
    }

    /**
     * Parses an {@code <effect>} child element into a {@link VisualEffect}.
     * Wire format: {@code <effect id="..." locallyApplied="true|false"> <property .../> ... </effect>}
     */
    private VisualEffect parseVisualEffect(Element elem) {
        String effectId = elem.hasAttribute("id") ? elem.getAttribute("id") : "";
        VisualEffect effect = new VisualEffect(effectId.isEmpty() ? "unknown" : effectId);
        if(elem.hasAttribute("hidden")) effect.setHidden(Boolean.parseBoolean(elem.getAttribute("hidden")));
        if (elem.hasAttribute("locallyApplied")) {
            effect.setLocallyApplied(Boolean.parseBoolean(elem.getAttribute("locallyApplied")));
        }
        // Parse child <property> elements
        NodeList children = elem.getChildNodes();
        for (int i = 0; i < children.getLength(); i++) {
            Node n = children.item(i);
            if (n.getNodeType() == Node.ELEMENT_NODE) {
                Element child = (Element) n;
                if ("property".equals(child.getTagName())) {
                    ElementProperty prop = parseProperty(child);
                    effect.setProperty(prop);
                    if (prop.isKeyed() && prop.getKeyable() != null) {
                        if ("float".equals(prop.getType()) || "int".equals(prop.getType())) {
                            @SuppressWarnings("unchecked")
                            Keyable<Float> floatKeyable = (Keyable<Float>) prop.getKeyable();
                            effect.setAnimatedFloatProperty(prop.getName(), floatKeyable);
                        }
                    }
                } else {
                    String tag = child.getTagName();
                    Keyable<Float> kf = parseFloatKeyable(child, 0f);
                    effect.setAnimatedFloatProperty(tag, kf);
                }
            }
        }
        return effect;
    }

    private ElementProperty parseProperty(Element propElem) {
        String name = propElem.getAttribute("name");
        String type = propElem.getAttribute("type");
        String val = propElem.hasAttribute("value") ? propElem.getAttribute("value") : null;
        NodeList kfs = propElem.getElementsByTagName("kf");
        if (kfs.getLength() > 0) {
            Keyable<?> keyable;
            if ("float".equals(type) || "int".equals(type)) {
                keyable = parseFloatKeyable(propElem, 0f);
            } else if ("vec2".equals(type)) {
                keyable = parseVec2Keyable(propElem, new float[]{0f, 0f});
            } else if ("quat".equals(type)) {
                Keyable<float[]> quaternion = new Keyable<>(new float[]{0f,0f,0f,1f});
                for (int i=0;i<kfs.getLength();i++) {
                    Element kf=(Element)kfs.item(i);
                    String[] parts=kf.getAttribute("v").split(",");
                    if (parts.length!=4) throw new IllegalArgumentException("Quaternion needs four components");
                    float[] values=new float[4];
                    for (int j=0;j<4;j++) values[j]=Float.parseFloat(parts[j]);
                    quaternion.addKeyframe(new Keyframe<>(parseFloat(kf.getAttribute("t"),0f), values, Easing.parse(kf.getAttribute("e"))));
                }
                keyable=quaternion;
            } else if ("vec3".equals(type)) {
                keyable = parseVec3Keyable(propElem, new float[]{0f, 0f, 0f});
            } else {
                keyable = parseStringKeyable(propElem, "");
            }
            return new ElementProperty(name, type, val, keyable);
        } else {
            return new ElementProperty(name, type, val);
        }
    }
}
