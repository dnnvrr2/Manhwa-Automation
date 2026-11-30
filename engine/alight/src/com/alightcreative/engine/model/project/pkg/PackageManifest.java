package com.alightcreative.engine.model.project.pkg;

import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.util.*;

/**
 * Clean-room representation of {@code manifest.txt} in portable {@code .amproject} archives.
 * Matches grammar from {@code AVl.KLa} (exporter) and {@code AVl.TX} (importer).
 *
 * <p>Format:
 * <pre>
 *   &lt;hash&gt;:&lt;filename&gt;
 *   &lt;hash&gt;:&lt;filename&gt;:&lt;proxyHash&gt;
 * </pre>
 */
public class PackageManifest {

    public static class Entry {
        private final String hash;
        private final String filename;
        private final String proxyHash;

        public Entry(String hash, String filename) {
            this(hash, filename, null);
        }

        public Entry(String hash, String filename, String proxyHash) {
            this.hash = Objects.requireNonNull(hash, "hash cannot be null").trim();
            this.filename = Objects.requireNonNull(filename, "filename cannot be null").trim();
            this.proxyHash = proxyHash != null && !proxyHash.trim().isEmpty() ? proxyHash.trim() : null;
        }

        public String getHash() {
            return hash;
        }

        public String getFilename() {
            return filename;
        }

        public String getProxyHash() {
            return proxyHash;
        }

        public String toLine() {
            if (proxyHash != null) {
                return hash + ":" + filename + ":" + proxyHash;
            } else {
                return hash + ":" + filename;
            }
        }

        @Override
        public boolean equals(Object o) {
            if (this == o) return true;
            if (!(o instanceof Entry)) return false;
            Entry entry = (Entry) o;
            return Objects.equals(hash, entry.hash) &&
                    Objects.equals(filename, entry.filename) &&
                    Objects.equals(proxyHash, entry.proxyHash);
        }

        @Override
        public int hashCode() {
            return Objects.hash(hash, filename, proxyHash);
        }
    }

    private final List<Entry> entries = new ArrayList<>();

    public PackageManifest() {}

    public void addEntry(Entry entry) {
        if (entry != null) {
            entries.add(entry);
        }
    }

    public void addEntry(String hash, String filename) {
        addEntry(new Entry(hash, filename));
    }

    public void addEntry(String hash, String filename, String proxyHash) {
        addEntry(new Entry(hash, filename, proxyHash));
    }

    public List<Entry> getEntries() {
        return Collections.unmodifiableList(entries);
    }

    public Entry findByHash(String hash) {
        for (Entry e : entries) {
            if (e.getHash().equalsIgnoreCase(hash)) {
                return e;
            }
        }
        return null;
    }

    public Entry findByFilename(String filename) {
        for (Entry e : entries) {
            if (e.getFilename().equals(filename)) {
                return e;
            }
        }
        return null;
    }

    public String serialize() {
        StringBuilder sb = new StringBuilder();
        for (Entry entry : entries) {
            sb.append(entry.toLine()).append("\n");
        }
        return sb.toString();
    }

    public static PackageManifest parse(String text) {
        PackageManifest manifest = new PackageManifest();
        if (text == null) return manifest;
        String[] lines = text.split("\r?\n");
        for (String line : lines) {
            parseLine(manifest, line);
        }
        return manifest;
    }

    public static PackageManifest parse(InputStream is) throws IOException {
        PackageManifest manifest = new PackageManifest();
        if (is == null) return manifest;
        try (BufferedReader reader = new BufferedReader(new InputStreamReader(is, StandardCharsets.UTF_8))) {
            String line;
            while ((line = reader.readLine()) != null) {
                parseLine(manifest, line);
            }
        }
        return manifest;
    }

    private static void parseLine(PackageManifest manifest, String line) {
        line = line.trim();
        if (line.isEmpty() || line.startsWith("#") || !line.contains(":")) {
            // Discard lines lacking a colon per AVl.TX specification
            return;
        }
        String[] parts = line.split(":", -1);
        if (parts.length >= 2) {
            String hash = parts[0].trim();
            String filename = parts[1].trim();
            String proxy = parts.length > 2 ? parts[2].trim() : null;
            if (!hash.isEmpty() && !filename.isEmpty()) {
                manifest.addEntry(new Entry(hash, filename, proxy));
            }
        }
    }
}
