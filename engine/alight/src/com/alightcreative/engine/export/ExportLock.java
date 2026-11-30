package com.alightcreative.engine.export;

import java.util.concurrent.Callable;
import java.util.concurrent.locks.ReentrantLock;

/**
 * Concurrency guard protecting the scene graph and renderer against concurrent mutations
 * during video encoding iterations, reconstructed from {@code SceneExporterKt.EXPORT_LOCK}.
 */
public class ExportLock {

    private static final ReentrantLock LOCK = new ReentrantLock();

    public static void lockForExport() {
        LOCK.lock();
    }

    public static void unlockForExport() {
        if (LOCK.isHeldByCurrentThread()) {
            LOCK.unlock();
        }
    }

    public static boolean isLockedForExport() {
        return LOCK.isLocked();
    }

    public static void withLockForExport(Runnable action) {
        lockForExport();
        try {
            action.run();
        } finally {
            unlockForExport();
        }
    }

    public static <T> T withLockForExport(Callable<T> action) throws Exception {
        lockForExport();
        try {
            return action.call();
        } finally {
            unlockForExport();
        }
    }
}
