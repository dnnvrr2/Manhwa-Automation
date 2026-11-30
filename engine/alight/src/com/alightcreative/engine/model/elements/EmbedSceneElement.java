package com.alightcreative.engine.model.elements;

import com.alightcreative.engine.model.scene.Scene;

/**
 * Clean-room model for {@code <embedScene>} elements.
 */
public class EmbedSceneElement extends SceneElement {

    public static final String TAG = "embedScene";

    private String link;
    private Scene embeddedScene;

    public EmbedSceneElement(long id, int startTime, int endTime) {
        super(id, TAG, startTime, endTime);
    }

    @Override
    public ElementCapability getCapabilities() {
        return ElementCapability.EMBED_SCENE;
    }

    public String getLink() {
        return link;
    }

    public void setLink(String link) {
        this.link = link;
    }

    public Scene getEmbeddedScene() {
        return embeddedScene;
    }

    public void setEmbeddedScene(Scene embeddedScene) {
        this.embeddedScene = embeddedScene;
    }
}
