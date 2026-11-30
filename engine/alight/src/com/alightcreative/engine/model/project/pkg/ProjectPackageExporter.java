package com.alightcreative.engine.model.project.pkg;

import com.alightcreative.engine.model.scene.Scene;
import com.alightcreative.engine.model.scene.serializer.SceneXmlSerializer;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.Map;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;

/**
 * Clean-room exporter for portable {@code .amproject} ZIP archives.
 * Matches {@code AVl.KLa} packaging contracts.
 */
public class ProjectPackageExporter {

    private final SceneXmlSerializer sceneSerializer;

    public ProjectPackageExporter() {
        this(new SceneXmlSerializer());
    }

    public ProjectPackageExporter(SceneXmlSerializer sceneSerializer) {
        this.sceneSerializer = sceneSerializer;
    }

    public void export(ProjectPackage pkg, OutputStream out) throws IOException {
        try (ZipOutputStream zos = new ZipOutputStream(out)) {
            // 1. Write manifest.txt
            if (!pkg.getManifest().getEntries().isEmpty()) {
                ZipEntry manifestEntry = new ZipEntry("manifest.txt");
                zos.putNextEntry(manifestEntry);
                zos.write(pkg.getManifest().serialize().getBytes(StandardCharsets.UTF_8));
                zos.closeEntry();
            }

            // 2. Write primary root scene XML
            if (pkg.getRootScene() != null) {
                String entryName = pkg.getPrimaryEntryName();
                ZipEntry rootEntry = new ZipEntry(entryName);
                zos.putNextEntry(rootEntry);
                String xml = sceneSerializer.serialize(pkg.getRootScene());
                zos.write(xml.getBytes(StandardCharsets.UTF_8));
                zos.closeEntry();
            }

            // 3. Write linked / nested scene XML files
            for (Map.Entry<String, Scene> entry : pkg.getLinkedScenes().entrySet()) {
                ZipEntry sceneEntry = new ZipEntry(entry.getKey());
                zos.putNextEntry(sceneEntry);
                String xml = sceneSerializer.serialize(entry.getValue());
                zos.write(xml.getBytes(StandardCharsets.UTF_8));
                zos.closeEntry();
            }

            // 4. Write bundled media files
            for (Map.Entry<String, byte[]> entry : pkg.getMediaFiles().entrySet()) {
                ZipEntry mediaEntry = new ZipEntry(entry.getKey());
                zos.putNextEntry(mediaEntry);
                zos.write(entry.getValue());
                zos.closeEntry();
            }
        }
    }

    public byte[] exportToBytes(ProjectPackage pkg) throws IOException {
        ByteArrayOutputStream baos = new ByteArrayOutputStream();
        export(pkg, baos);
        return baos.toByteArray();
    }
}
