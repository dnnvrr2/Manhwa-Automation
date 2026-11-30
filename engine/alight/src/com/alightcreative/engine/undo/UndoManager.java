package com.alightcreative.engine.undo;

import java.util.ArrayDeque;
import java.util.Deque;
import java.util.Objects;
import java.util.function.Consumer;

/**
 * Clean-room implementation of the Alight Motion {@code UndoManager}.
 * Reconstructed from {@code LhqP/h;} in {@code classes3.dex}.
 *
 * <p>Supports state change registration with equality gating,
 * multi-step batching via {@link #beginBatch()} and {@link #endBatch()},
 * and past/future stack management.
 *
 * @param <T> Document or scene state type
 */
public class UndoManager<T> {

    private final String tag;
    private T presentState;
    private final Consumer<T> applyNewState;

    private final Deque<T> past = new ArrayDeque<>();
    private final Deque<T> future = new ArrayDeque<>();

    private boolean isBatchActive = false;
    private T batchInitialState = null;

    public UndoManager(String tag, T initialState, Consumer<T> applyNewState) {
        this.tag = Objects.requireNonNull(tag, "tag cannot be null");
        this.presentState = initialState;
        this.applyNewState = applyNewState;
    }

    /**
     * Registers a potential new document state.
     * Skips registration if {@code newState.equals(presentState)}.
     */
    public synchronized boolean registerDocState(T newState) {
        if (Objects.equals(presentState, newState)) {
            // "Skip document state change; states are identical"
            return false;
        }

        if (isBatchActive) {
            // In active batch: keep original state in batchInitialState, just update presentState
            presentState = newState;
            return true;
        }

        if (presentState != null) {
            past.push(presentState);
        }
        presentState = newState;
        future.clear();
        return true;
    }

    /**
     * Opens an active batch. Subsequent state changes during the batch
     * will be coalesced into a single undo step.
     */
    public synchronized void beginBatch() {
        if (!isBatchActive) {
            isBatchActive = true;
            batchInitialState = presentState;
        }
    }

    /**
     * Closes an active batch. If the final state differs from the batch's initial state,
     * the initial state is committed to the past stack.
     */
    public synchronized void endBatch() {
        if (isBatchActive) {
            isBatchActive = false;
            if (batchInitialState != null && !Objects.equals(batchInitialState, presentState)) {
                past.push(batchInitialState);
                future.clear();
            }
            batchInitialState = null;
        }
    }

    public synchronized boolean canUndo() {
        return !past.isEmpty();
    }

    public synchronized boolean canRedo() {
        return !future.isEmpty();
    }

    public synchronized boolean undo() {
        if (!canUndo()) return false;
        if (presentState != null) {
            future.push(presentState);
        }
        presentState = past.pop();
        if (applyNewState != null) {
            applyNewState.accept(presentState);
        }
        return true;
    }

    public synchronized boolean redo() {
        if (!canRedo()) return false;
        if (presentState != null) {
            past.push(presentState);
        }
        presentState = future.pop();
        if (applyNewState != null) {
            applyNewState.accept(presentState);
        }
        return true;
    }

    public synchronized T getPresentState() {
        return presentState;
    }

    public synchronized int getPastCount() {
        return past.size();
    }

    public synchronized int getFutureCount() {
        return future.size();
    }

    public String getTag() {
        return tag;
    }

    public synchronized void clear() {
        past.clear();
        future.clear();
        isBatchActive = false;
        batchInitialState = null;
    }
}
