package com.alightcreative.engine.model.scene;

import org.w3c.dom.*;
import javax.xml.XMLConstants;
import javax.xml.parsers.DocumentBuilder;
import javax.xml.parsers.DocumentBuilderFactory;
import javax.xml.transform.TransformerFactory;
import javax.xml.transform.OutputKeys;
import javax.xml.transform.dom.DOMSource;
import javax.xml.transform.stream.StreamResult;
import java.io.StringReader;
import java.io.StringWriter;
import java.util.*;
import org.xml.sax.InputSource;

/** Secure XML IO and a three-way merge that retains unmodelled interchange data. */
public final class SceneXml {
    private SceneXml() {}

    public static DocumentBuilder newBuilder() throws Exception {
        DocumentBuilderFactory f = DocumentBuilderFactory.newInstance();
        f.setFeature(XMLConstants.FEATURE_SECURE_PROCESSING, true);
        f.setFeature("http://apache.org/xml/features/disallow-doctype-decl", true);
        f.setFeature("http://xml.org/sax/features/external-general-entities", false);
        f.setFeature("http://xml.org/sax/features/external-parameter-entities", false);
        f.setAttribute(XMLConstants.ACCESS_EXTERNAL_DTD, "");
        f.setAttribute(XMLConstants.ACCESS_EXTERNAL_SCHEMA, "");
        f.setXIncludeAware(false);
        f.setExpandEntityReferences(false);
        DocumentBuilder b = f.newDocumentBuilder();
        b.setErrorHandler(new org.xml.sax.helpers.DefaultHandler() {
            @Override public void error(org.xml.sax.SAXParseException e) throws org.xml.sax.SAXException { throw e; }
            @Override public void fatalError(org.xml.sax.SAXParseException e) throws org.xml.sax.SAXException { throw e; }
        });
        return b;
    }

    public static Document parse(String xml) throws Exception {
        return newBuilder().parse(new InputSource(new StringReader(xml)));
    }

    public static String write(Node node) {
        try {
            TransformerFactory f = TransformerFactory.newInstance();
            f.setFeature(XMLConstants.FEATURE_SECURE_PROCESSING, true);
            f.setAttribute(XMLConstants.ACCESS_EXTERNAL_DTD, "");
            f.setAttribute(XMLConstants.ACCESS_EXTERNAL_STYLESHEET, "");
            var t = f.newTransformer();
            t.setOutputProperty(OutputKeys.OMIT_XML_DECLARATION, "yes");
            StringWriter result = new StringWriter();
            t.transform(new DOMSource(node), new StreamResult(result));
            return result.toString();
        } catch (Exception e) { throw new IllegalStateException("Cannot write scene XML", e); }
    }

    public static String merge(String original, String baseline, String edited) {
        if (baseline.equals(edited)) return original;
        try {
            Element target = parse(original).getDocumentElement();
            mergeElement(target, parse(baseline).getDocumentElement(), parse(edited).getDocumentElement());
            return write(target);
        } catch (Exception e) { throw new IllegalStateException("Cannot preserve scene XML", e); }
    }

    private static void mergeElement(Element target, Element before, Element after) {
        Set<String> attrs = new LinkedHashSet<>();
        for (int i=0;i<before.getAttributes().getLength();i++) attrs.add(before.getAttributes().item(i).getNodeName());
        for (int i=0;i<after.getAttributes().getLength();i++) attrs.add(after.getAttributes().item(i).getNodeName());
        for (String name : attrs) {
            if (before.hasAttribute(name) == after.hasAttribute(name) && before.getAttribute(name).equals(after.getAttribute(name))) continue;
            if (after.hasAttribute(name)) target.setAttribute(name, after.getAttribute(name));
            else target.removeAttribute(name);
        }
        Map<String,Element> oldChildren = children(before), newChildren = children(after), originals = children(target);
        if (oldChildren.isEmpty() && newChildren.isEmpty()) {
            String oldText=before.getTextContent(), newText=after.getTextContent();
            boolean meaningful="content".equals(after.getTagName()) || !oldText.trim().isEmpty() || !newText.trim().isEmpty();
            if (meaningful && !oldText.equals(newText)) target.setTextContent(newText);
            return;
        }
        for (Map.Entry<String,Element> entry : oldChildren.entrySet()) {
            Element existing = originals.get(entry.getKey()), replacement = newChildren.get(entry.getKey());
            if (existing == null) continue;
            if (replacement == null) target.removeChild(existing);
            else mergeElement(existing, entry.getValue(), replacement);
        }
        for (Map.Entry<String,Element> entry : newChildren.entrySet()) {
            if (!oldChildren.containsKey(entry.getKey())) target.appendChild(target.getOwnerDocument().importNode(entry.getValue(), true));
            else if (!originals.containsKey(entry.getKey()) && !write(oldChildren.get(entry.getKey())).equals(write(entry.getValue()))) {
                target.appendChild(target.getOwnerDocument().importNode(entry.getValue(), true));
            }
        }
        // Preserve unknown children in their original slots while applying modeled sibling order.
        if (new ArrayList<>(oldChildren.keySet()).equals(new ArrayList<>(newChildren.keySet()))) return;
        List<Element> slots = new ArrayList<>();
        for (Node n=target.getFirstChild();n!=null;n=n.getNextSibling()) {
            if (n instanceof Element && newChildren.containsKey(keyOf((Element)n, target))) slots.add((Element)n);
        }
        Map<String,Element> now = children(target);
        List<Node> markers = new ArrayList<>();
        for (Element slot : slots) { Node marker=target.getOwnerDocument().createComment("order"); target.replaceChild(marker,slot); markers.add(marker); }
        int index=0;
        for (String key : newChildren.keySet()) {
            Element item=now.get(key);
            if (item!=null && index<markers.size()) target.replaceChild(item,markers.get(index++));
        }
    }

    private static String keyOf(Element element, Element parent) {
        for (Map.Entry<String,Element> e : children(parent).entrySet()) if (e.getValue()==element) return e.getKey();
        throw new IllegalStateException("Missing child");
    }

    private static Map<String,Element> children(Element parent) {
        Map<String,Element> result = new LinkedHashMap<>();
        Map<String,Integer> counts = new HashMap<>();
        for (Node n=parent.getFirstChild();n!=null;n=n.getNextSibling()) if (n instanceof Element) {
            Element e=(Element)n;
            String base=e.getTagName();
            if (e.hasAttribute("id")) base += "#"+e.getAttribute("id");
            else if (e.hasAttribute("name")) base += "@"+e.getAttribute("name");
            else if ("media".equals(e.getTagName())) base += "@"+e.getAttribute("uri");
            else if (e.hasAttribute("t") && ("kf".equals(e.getTagName()) || "bookmark".equals(e.getTagName()))) {
                String time=e.getAttribute("t");
                try { time="kf".equals(e.getTagName())?Float.toString(Float.parseFloat(time)):Long.toString(Long.parseLong(time)); }
                catch (NumberFormatException ignored) { /* Keep an opaque malformed timestamp unchanged. */ }
                base += "@"+time;
            }
            int occurrence=counts.merge(base,1,Integer::sum);
            result.put(base+":"+occurrence,e);
        }
        return result;
    }
}
