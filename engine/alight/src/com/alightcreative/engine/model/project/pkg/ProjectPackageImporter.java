package com.alightcreative.engine.model.project.pkg;

import com.alightcreative.engine.model.scene.Scene;
import com.alightcreative.engine.model.scene.parser.SceneXmlParser;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;

/**
 * Clean-room importer for portable {@code .amproject} ZIP archives.
 * Matches {@code AVl.TX} deserialization and asset remapping contracts.
 */
public class ProjectPackageImporter {

    private final SceneXmlParser sceneParser;

    public ProjectPackageImporter() {
        this(new SceneXmlParser());
    }

    public ProjectPackageImporter(SceneXmlParser sceneParser) {
        this.sceneParser = sceneParser;
    }

    public ProjectPackage importPackage(InputStream in) throws Exception {
        ProjectPackage pkg = new ProjectPackage();
        Map<String, String> xmlEntries = new LinkedHashMap<>();

        try (ZipInputStream zis = new ZipInputStream(in)) {
            ZipEntry entry;
            while ((entry = zis.getNextEntry()) != null) {
                String name = entry.getName();
                byte[] data = readAllBytes(zis);

                if ("manifest.txt".equalsIgnoreCase(name)) {
                    PackageManifest manifest = PackageManifest.parse(new String(data, StandardCharsets.UTF_8));
                    pkg.setManifest(manifest);
                } else if (name.endsWith(".xml")) {
                    xmlEntries.put(name, new String(data, StandardCharsets.UTF_8));
                } else if (!entry.isDirectory()) {
                    pkg.addMediaFile(name, data);
                }
                zis.closeEntry();
            }
        }

        // Parse XML entries into scenes
        if (!xmlEntries.isEmpty()) {
            // Find root scene entry: prefer project.xml or the first XML entry
            String rootEntryName = null;
            for (String name : xmlEntries.keySet()) {
                if ("project.xml".equalsIgnoreCase(name)) {
                    rootEntryName = name;
                    break;
                }
            }
            if (rootEntryName == null) {
                rootEntryName = xmlEntries.keySet().iterator().next();
            }

            pkg.setPrimaryEntryName(rootEntryName);
            Scene rootScene = sceneParser.parse(xmlEntries.get(rootEntryName));
            pkg.setRootScene(rootScene);

            for (Map.Entry<String, String> xmlEntry : xmlEntries.entrySet()) {
                if (!xmlEntry.getKey().equals(rootEntryName)) {
                    Scene linkedScene = sceneParser.parse(xmlEntry.getValue());
                    pkg.addLinkedScene(xmlEntry.getKey(), linkedScene);
                }
            }
        }

        return pkg;
    }

    public ProjectPackage importPackage(byte[] packageBytes) throws Exception {
        try (ByteArrayInputStream bais = new ByteArrayInputStream(packageBytes)) {
            return importPackage(bais);
        }
    }

    private byte[] readAllBytes(InputStream is) throws IOException {
        ByteArrayOutputStream buffer = new ByteArrayOutputStream();
        byte[] data = new byte[8192];
        int nRead;
        while ((nRead = is.read(data, 0, data.length)) != -1) {
            buffer.write(data, 0, nRead);
        }
        return buffer.toByteArray();
    }
}
