export interface EngineControlSnapshot {
  isPaused: boolean;
  pausedByUser: boolean;
  wasDismissed: boolean;
  progress: { current: number; total: number };
}

type EngineListener = (snapshot: EngineControlSnapshot) => void;

/**
 * Pure engine control state machine (zero UI, React, or notification imports).
 * Notifications and the UI store both subscribe to this single controller.
 */
export class EngineController {
  private _isPaused = false;
  private _pausedByUser = false;
  private _wasDismissed = false;
  private _resumePromise: Promise<boolean> | null = null;
  private _resumeResolver: ((shouldContinue: boolean) => void) | null = null;
  private _currentProgress = { current: 0, total: 0 };
  private _listeners = new Set<EngineListener>();

/** Returns current pause state without subscribing. */
  isPaused(): boolean {
    return this._isPaused;
  }

/** Distinguishes explicit user pauses from system or notification pauses. */
  isPausedByUser(): boolean {
    return this._pausedByUser;
  }

/** True if the user swiped away the paused notification to stop the loop. */
  wasDismissed(): boolean {
    return this._wasDismissed;
  }

/** Updates cached progress mirrored into the notification observer. */
  setProgress(current: number, total: number) {
    this._currentProgress = { current, total };
  }

/** Returns the latest cached progress counts. */
  getProgress() {
    return this._currentProgress;
  }

/** Returns an immutable snapshot of pause, dismissal, and progress state. */
  getSnapshot(): EngineControlSnapshot {
    return {
      isPaused: this._isPaused,
      pausedByUser: this._pausedByUser,
      wasDismissed: this._wasDismissed,
      progress: this._currentProgress,
    };
  }

/** Registers a listener invoked on state changes; returns an unsubscribe callback. */
  subscribe(listener: EngineListener): () => void {
    this._listeners.add(listener);
    return () => {
      this._listeners.delete(listener);
    };
  }

  private _notify() {
    const snap = this.getSnapshot();
    for (const listener of this._listeners) {
      try {
        listener(snap);
      } catch (err) {
        console.error('[EngineController] Listener error:', err);
      }
    }
  }

/** Pauses execution by creating a gate Promise awaited between jobs. */
  pause(byUser = false) {
    if (this._isPaused) {
      if (byUser && !this._pausedByUser) {
        this._pausedByUser = true;
        this._notify();
      }
      return;
    }
    this._isPaused = true;
    this._pausedByUser = byUser;
    this._wasDismissed = false;
    this._resumePromise = new Promise<boolean>((resolve) => {
      this._resumeResolver = resolve;
    });
    this._notify();
    console.log('[EngineController] Engine paused at progress:', this._currentProgress, 'byUser:', byUser);
  }

/** Clears pause state and resolves the gate Promise to continue processing. */
  resume() {
    if (!this._isPaused) return;
    this._isPaused = false;
    this._pausedByUser = false;
    this._wasDismissed = false;
    const resolver = this._resumeResolver;
    this._resumePromise = null;
    this._resumeResolver = null;
    resolver?.(true);
    this._notify();
    console.log('[EngineController] Engine resumed.');
  }

/** Resolves the pause gate with `false` so the processing loop exits cleanly. */
  dismiss() {
    if (!this._isPaused) return;
    this._isPaused = false;
    this._pausedByUser = false;
    this._wasDismissed = true;
    const resolver = this._resumeResolver;
    this._resumePromise = null;
    this._resumeResolver = null;
    resolver?.(false);
    this._notify();
    console.log('[EngineController] Paused notification dismissed. Engine stopped.');
  }

/** Suspends the loop while paused; returns `false` if dismissed by the user. */
  async waitForResume(): Promise<boolean> {
    if (!this._isPaused || !this._resumePromise) {
      return true;
    }
    return await this._resumePromise;
  }

/** Clears transient dismissal state and auto-resumes non-user pauses after a run. */
  reset() {
    this._wasDismissed = false;
    if (this._isPaused && !this._pausedByUser) {
      this.resume();
    }
  }
}

export const engineControl = new EngineController();
