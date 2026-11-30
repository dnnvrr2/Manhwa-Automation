package com.alightcreative.engine.model.effects;

import java.util.Objects;

/**
 * Clean-room model representing an individual rendering pass inside an effect's multi-pass pipeline.
 */
public class RenderPass {

    private final String target;
    private final String blend;
    private final String source;
    private final String shaderGroup;

    public RenderPass(String target, String blend, String source, String shaderGroup) {
        this.target = target != null ? target : "output";
        this.blend = blend != null ? blend : "normal";
        this.source = source != null ? source : "input";
        this.shaderGroup = shaderGroup != null ? shaderGroup : "default";
    }

    public RenderPass(String target, String source) {
        this(target, "normal", source, "default");
    }

    public String getTarget() {
        return target;
    }

    public String getBlend() {
        return blend;
    }

    public String getSource() {
        return source;
    }

    public String getShaderGroup() {
        return shaderGroup;
    }

    @Override
    public boolean equals(Object o) {
        if (this == o) return true;
        if (o == null || getClass() != o.getClass()) return false;
        RenderPass that = (RenderPass) o;
        return Objects.equals(target, that.target) &&
                Objects.equals(blend, that.blend) &&
                Objects.equals(source, that.source) &&
                Objects.equals(shaderGroup, that.shaderGroup);
    }

    @Override
    public int hashCode() {
        return Objects.hash(target, blend, source, shaderGroup);
    }

    @Override
    public String toString() {
        return "RenderPass{" +
                "target='" + target + '\'' +
                ", blend='" + blend + '\'' +
                ", source='" + source + '\'' +
                ", shaderGroup='" + shaderGroup + '\'' +
                '}';
    }
}
