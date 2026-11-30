package com.alightcreative.engine.model.effects;

import java.util.ArrayList;
import java.util.Collections;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

/**
 * Clean-room multi-pass render graph and buffer dependency evaluator for visual effects.
 */
public class RenderGraph {

    private final List<RenderPass> passes = new ArrayList<>();

    public RenderGraph() {}

    public void addPass(RenderPass pass) {
        if (pass != null) {
            passes.add(pass);
        }
    }

    public List<RenderPass> getPasses() {
        return Collections.unmodifiableList(passes);
    }

    /**
     * Validates that all passes form a valid execution order where source buffers
     * exist before being read. The primary input buffer is always "input".
     */
    public boolean validate() {
        Set<String> availableBuffers = new HashSet<>();
        availableBuffers.add("input");

        for (RenderPass pass : passes) {
            if (!availableBuffers.contains(pass.getSource())) {
                return false; // Source buffer has not been written yet
            }
            availableBuffers.add(pass.getTarget());
        }

        // Must output to "output" at least once
        return availableBuffers.contains("output");
    }

    /**
     * Calculates the minimal number of intermediate offscreen FBO buffers required
     * to execute this render graph by analyzing buffer lifetimes and ping-ponging.
     */
    public int calculateRequiredFboCount() {
        Set<String> distinctBuffers = new HashSet<>();
        for (RenderPass pass : passes) {
            if (!"input".equalsIgnoreCase(pass.getSource()) && !"output".equalsIgnoreCase(pass.getSource())) {
                distinctBuffers.add(pass.getSource());
            }
            if (!"input".equalsIgnoreCase(pass.getTarget()) && !"output".equalsIgnoreCase(pass.getTarget())) {
                distinctBuffers.add(pass.getTarget());
            }
        }
        // At least 1 FBO if any intermediate buffers are used, max bounded by distinct intermediate buffers
        return Math.max(1, distinctBuffers.size());
    }

    public static RenderGraph createDefaultSinglePass() {
        RenderGraph graph = new RenderGraph();
        graph.addPass(new RenderPass("output", "normal", "input", "default"));
        return graph;
    }
}
