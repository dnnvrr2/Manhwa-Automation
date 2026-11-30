package com.alightcreative.engine.model.project.storage;

import com.alightcreative.engine.model.scene.Scene;
import com.alightcreative.engine.model.scene.parser.SceneXmlParser;
import com.alightcreative.engine.model.scene.serializer.SceneXmlSerializer;

import java.io.File;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.StandardCopyOption;
import java.util.*;

/**
 * Clean-room implementation of Alight Motion editor autosave, atomic save transactions,
 * and crash recovery pipelines, reconstructed from {@code FKt.Tn.w}, {@code FQ.xfY},
 * and {@code project.xfY.db}.
 */
public class ProjectStorageManager {

    private final File projectsDir;
    private final SceneXmlSerializer serializer;
    private final SceneXmlParser parser;

    public ProjectStorageManager(File projectsDir) {
        this(projectsDir, new SceneXmlSerializer(), new SceneXmlParser());
    }

    public ProjectStorageManager(File projectsDir, SceneXmlSerializer serializer, SceneXmlParser parser) {
        this.projectsDir = Objects.requireNonNull(projectsDir, "projectsDir cannot be null");
        if (!this.projectsDir.exists()) {
            this.projectsDir.mkdirs();
        }
        this.serializer = serializer != null ? serializer : new SceneXmlSerializer();
        this.parser = parser != null ? parser : new SceneXmlParser();
    }

    public File getProjectsDir() {
        return projectsDir;
    }

    public File getPrimaryFile(UUID id) {
        return new File(projectsDir, id.toString() + ".xml");
    }

    public File getTempFile(UUID id) {
        return new File(projectsDir, id.toString() + ".xmltmp");
    }

    public File getBackupFile(UUID id) {
        return new File(projectsDir, id.toString() + ".xmlbak");
    }

    public File getSecondaryBackupFile(UUID id) {
        return new File(projectsDir, id.toString() + ".xml.bak");
    }

    /**
     * Executes the atomic editor save transaction:
     * <ol>
     *   <li>Serialize scene and write to {@code <UUID>.xmltmp}.</li>
     *   <li>If {@code <UUID>.xml} already exists, move/copy it to backup {@code <UUID>.xmlbak}.</li>
     *   <li>Atomically rename {@code <UUID>.xmltmp} to {@code <UUID>.xml}.</li>
     * </ol>
     */
    public synchronized void saveProject(UUID id, Scene scene) throws IOException {
        Objects.requireNonNull(id, "id cannot be null");
        Objects.requireNonNull(scene, "scene cannot be null");

        File primary = getPrimaryFile(id);
        File temp = getTempFile(id);
        File backup = getBackupFile(id);

        String xml = serializer.serialize(scene);
        try { parser.parse(xml); }
        catch (Exception e) { throw new IOException("Refusing to save invalid scene XML", e); }

        // 1. Write to temporary file
        Files.write(temp.toPath(), xml.getBytes(StandardCharsets.UTF_8));

        // 2. If primary already exists, create backup
        if (primary.exists()) {
            try {
                Files.move(primary.toPath(), backup.toPath(), StandardCopyOption.REPLACE_EXISTING);
            } catch (IOException e) {
                // Fallback to copy if move fails across filesystems
                Files.copy(primary.toPath(), backup.toPath(), StandardCopyOption.REPLACE_EXISTING);
            }
        }

        // 3. Atomically replace primary with the validated temporary write
        Files.move(temp.toPath(), primary.toPath(), StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE);
    }

    /**
     * Reconstructed 4-stage crash recovery resolution from {@code project.xfY.db}:
     * <ol>
     *   <li>Primary file: {@code <UUID>.xml}</li>
     *   <li>Primary backup: {@code <UUID>.xmlbak}</li>
     *   <li>Temp file: {@code <UUID>.xmltmp}</li>
     *   <li>Secondary backup: {@code <UUID>.xml.bak}</li>
     * </ol>
     * Takes the first successfully parsed result.
     */
    public synchronized LoadResult loadProject(UUID id) {
        Objects.requireNonNull(id, "id cannot be null");

        File[] candidates = new File[]{
                getPrimaryFile(id),
                getBackupFile(id),
                getTempFile(id),
                getSecondaryBackupFile(id)
        };

        ProjectSummary.SourceType[] types = new ProjectSummary.SourceType[]{
                ProjectSummary.SourceType.PRIMARY,
                ProjectSummary.SourceType.BACKUP,
                ProjectSummary.SourceType.TEMP,
                ProjectSummary.SourceType.SECONDARY_BACKUP
        };

        List<Exception> errors = new ArrayList<>();

        for (int i = 0; i < candidates.length; i++) {
            File candidate = candidates[i];
            if (candidate.exists() && candidate.isFile() && candidate.length() > 0) {
                try {
                    String content = new String(Files.readAllBytes(candidate.toPath()), StandardCharsets.UTF_8);
                    Scene scene = parser.parse(content);
                    if (scene != null) {
                        return new LoadResult(scene, types[i], candidate);
                    }
                } catch (Exception e) {
                    errors.add(new IOException("Failed to load candidate: " + candidate.getName() + " - " + e.getMessage(), e));
                }
            }
        }

        return new LoadResult(null, ProjectSummary.SourceType.ERROR, null, errors);
    }

    /**
     * Lists all projects in {@code projectsDir}, recovering metadata for each discovered project ID.
     */
    public synchronized List<ProjectSummary> listProjects() {
        Set<UUID> discoveredIds = new LinkedHashSet<>();
        File[] files = projectsDir.listFiles();
        if (files == null) return Collections.emptyList();

        for (File f : files) {
            String name = f.getName();
            UUID id = extractUuid(name);
            if (id != null) {
                discoveredIds.add(id);
            }
        }

        List<ProjectSummary> summaries = new ArrayList<>();
        for (UUID id : discoveredIds) {
            LoadResult result = loadProject(id);
            if (result.getScene() != null) {
                Scene s = result.getScene();
                long mtime = result.getSourceFile() != null ? result.getSourceFile().lastModified() : s.getModifiedTime();
                long size = result.getSourceFile() != null ? result.getSourceFile().length() : 0L;
                summaries.add(new ProjectSummary(
                        id, s.getTitle(), s.getWidth(), s.getHeight(), s.getFps(),
                        s.getTotalTime(), mtime, size, result.getSourceType()
                ));
            } else {
                summaries.add(new ProjectSummary(
                        id, "Corrupt Project", 0, 0, 0, 0,
                        0L, 0L, ProjectSummary.SourceType.ERROR
                ));
            }
        }

        return summaries;
    }

    public synchronized boolean deleteProject(UUID id) {
        boolean anyDeleted = false;
        File[] candidates = new File[]{
                getPrimaryFile(id),
                getBackupFile(id),
                getTempFile(id),
                getSecondaryBackupFile(id)
        };
        for (File f : candidates) {
            if (f.exists()) {
                if (f.delete()) {
                    anyDeleted = true;
                }
            }
        }
        return anyDeleted;
    }

    private UUID extractUuid(String filename) {
        try {
            int dotIdx = filename.indexOf('.');
            if (dotIdx > 0) {
                String candidate = filename.substring(0, dotIdx);
                return UUID.fromString(candidate);
            }
        } catch (Exception ignored) {}
        return null;
    }

    public static class LoadResult {
        private final Scene scene;
        private final ProjectSummary.SourceType sourceType;
        private final File sourceFile;
        private final List<Exception> suppressedErrors;

        public LoadResult(Scene scene, ProjectSummary.SourceType sourceType, File sourceFile) {
            this(scene, sourceType, sourceFile, Collections.emptyList());
        }

        public LoadResult(Scene scene, ProjectSummary.SourceType sourceType, File sourceFile, List<Exception> errors) {
            this.scene = scene;
            this.sourceType = sourceType;
            this.sourceFile = sourceFile;
            this.suppressedErrors = errors != null ? Collections.unmodifiableList(errors) : Collections.emptyList();
        }

        public Scene getScene() {
            return scene;
        }

        public ProjectSummary.SourceType getSourceType() {
            return sourceType;
        }

        public File getSourceFile() {
            return sourceFile;
        }

        public List<Exception> getSuppressedErrors() {
            return suppressedErrors;
        }

        public boolean isSuccess() {
            return scene != null;
        }
    }
}
