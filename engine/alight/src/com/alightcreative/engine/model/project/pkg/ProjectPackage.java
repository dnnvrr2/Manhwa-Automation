package com.alightcreative.engine.model.project.pkg;

import com.alightcreative.engine.model.scene.Scene;

import java.util.*;

/**
 * Clean-room representation of a portable Alight Motion project package (ZIP / {@code .amproject}).
 */
public class ProjectPackage {

    private String primaryEntryName = "project.xml";
    private Scene rootScene;
    private final Map<String, Scene> linkedScenes = new LinkedHashMap<>();
    private PackageManifest manifest = new PackageManifest();
    private final Map<String, byte[]> mediaFiles = new LinkedHashMap<>();

    public ProjectPackage() {}

    public ProjectPackage(Scene rootScene) {
        this.rootScene = rootScene;
    }

    public String getPrimaryEntryName() {
        return primaryEntryName;
    }

    public void setPrimaryEntryName(String primaryEntryName) {
        this.primaryEntryName = primaryEntryName != null ? primaryEntryName : "project.xml";
    }

    public Scene getRootScene() {
        return rootScene;
    }

    public void setRootScene(Scene rootScene) {
        this.rootScene = rootScene;
    }

    public Map<String, Scene> getLinkedScenes() {
        return Collections.unmodifiableMap(linkedScenes);
    }

    public void addLinkedScene(String entryName, Scene scene) {
        if (entryName != null && scene != null) {
            linkedScenes.put(entryName, scene);
        }
    }

    public PackageManifest getManifest() {
        return manifest;
    }

    public void setManifest(PackageManifest manifest) {
        this.manifest = manifest != null ? manifest : new PackageManifest();
    }

    public Map<String, byte[]> getMediaFiles() {
        return Collections.unmodifiableMap(mediaFiles);
    }

    public void addMediaFile(String archivePath, byte[] data) {
        if (archivePath != null && data != null) {
            mediaFiles.put(archivePath, data);
        }
    }

    public byte[] getMediaFile(String archivePath) {
        return mediaFiles.get(archivePath);
    }
}
