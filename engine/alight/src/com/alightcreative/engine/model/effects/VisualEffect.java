package com.alightcreative.engine.model.effects;

import com.alightcreative.engine.model.animation.Keyable;
import com.alightcreative.engine.model.elements.ElementProperty;

import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Objects;

/**
 * Clean-room model representing a visual effect instance applied to a SceneElement
 * (<effect id="..." locallyApplied="...">).
 */
public class VisualEffect {

    private final String id;
    private boolean locallyApplied = false;
    private boolean hidden;
    public boolean isHidden() { return hidden; }
    public void setHidden(boolean value) { hidden=value; }
    private final Map<String, ElementProperty> properties = new LinkedHashMap<>();
    private final Map<String, Keyable<Float>> animatedFloatProperties = new LinkedHashMap<>();

    public VisualEffect(String id) {
        this.id = Objects.requireNonNull(id, "effect id cannot be null");
    }

    public String getId() {
        return id;
    }

    public boolean isLocallyApplied() {
        return locallyApplied;
    }

    public void setLocallyApplied(boolean locallyApplied) {
        this.locallyApplied = locallyApplied;
    }

    public Map<String, ElementProperty> getProperties() {
        return Collections.unmodifiableMap(properties);
    }

    public void setProperty(ElementProperty property) {
        if (property != null) {
            properties.put(property.getName(), property);
        }
    }

    public ElementProperty getProperty(String name) {
        return properties.get(name);
    }

    public Map<String, Keyable<Float>> getAnimatedFloatProperties() {
        return Collections.unmodifiableMap(animatedFloatProperties);
    }

    public void setAnimatedFloatProperty(String name, Keyable<Float> keyable) {
        if (name != null && keyable != null) {
            animatedFloatProperties.put(name, keyable);
        }
    }

    public Keyable<Float> getAnimatedFloatProperty(String name) {
        return animatedFloatProperties.get(name);
    }

    private RenderGraph renderGraph = RenderGraph.createDefaultSinglePass();
    private final Map<String, ShaderDefinition> shaders = new LinkedHashMap<>();
    private final Map<String, EffectParamDefinition> paramDefinitions = new LinkedHashMap<>();
    private final Map<String, EffectPreset> presets = new LinkedHashMap<>();

    public RenderGraph getRenderGraph() {
        return renderGraph;
    }

    public void setRenderGraph(RenderGraph renderGraph) {
        if (renderGraph != null) {
            this.renderGraph = renderGraph;
        }
    }

    public Map<String, ShaderDefinition> getShaders() {
        return Collections.unmodifiableMap(shaders);
    }

    public void addShader(ShaderDefinition shader) {
        if (shader != null) {
            shaders.put(shader.getGroup(), shader);
        }
    }

    public Map<String, EffectParamDefinition> getParamDefinitions() {
        return Collections.unmodifiableMap(paramDefinitions);
    }

    public void addParamDefinition(EffectParamDefinition paramDef) {
        if (paramDef != null) {
            paramDefinitions.put(paramDef.getName(), paramDef);
        }
    }

    public Map<String, EffectPreset> getPresets() {
        return Collections.unmodifiableMap(presets);
    }

    public void addPreset(EffectPreset preset) {
        if (preset != null) {
            presets.put(preset.getId(), preset);
        }
    }
}
