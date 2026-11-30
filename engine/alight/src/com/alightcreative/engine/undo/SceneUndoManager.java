package com.alightcreative.engine.undo;

import com.alightcreative.engine.model.scene.Scene;
import com.alightcreative.engine.model.scene.SceneXml;
import com.alightcreative.engine.model.scene.parser.SceneXmlParser;
import com.alightcreative.engine.model.scene.serializer.SceneXmlSerializer;
import java.util.function.Consumer;

/** Scene editing history owns immutable XML snapshots, never mutable scene references. */
public final class SceneUndoManager {
    private final SceneXmlSerializer serializer = new SceneXmlSerializer();
    private final UndoManager<String> history;

    public SceneUndoManager(String tag, Scene initial, Consumer<Scene> apply) {
        history = new UndoManager<>(tag, snapshot(initial), xml -> {
            if (apply != null) apply.accept(restore(xml));
        });
    }

    private Scene restore(String xml) {
        try { return new SceneXmlParser().parse(xml); }
        catch (Exception e) { throw new IllegalStateException("Invalid scene snapshot", e); }
    }

    private String snapshot(Scene scene) {
        try { return SceneXml.write(SceneXml.parse(serializer.serialize(scene)).getDocumentElement()); }
        catch (Exception e) { throw new IllegalArgumentException("Cannot snapshot scene",e); }
    }

    public boolean registerDocState(Scene scene) { return history.registerDocState(snapshot(scene)); }
    public Scene getPresentState() { return restore(history.getPresentState()); }
    public void beginBatch() { history.beginBatch(); }
    public void endBatch() { history.endBatch(); }
    public boolean undo() { return history.undo(); }
    public boolean redo() { return history.redo(); }
    public boolean canUndo() { return history.canUndo(); }
    public boolean canRedo() { return history.canRedo(); }
    public void clear() { history.clear(); }
}
