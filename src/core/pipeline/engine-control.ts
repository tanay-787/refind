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

  isPaused(): boolean {
    return this._isPaused;
  }

  isPausedByUser(): boolean {
    return this._pausedByUser;
  }

  wasDismissed(): boolean {
    return this._wasDismissed;
  }

  setProgress(current: number, total: number) {
    this._currentProgress = { current, total };
  }

  getProgress() {
    return this._currentProgress;
  }

  getSnapshot(): EngineControlSnapshot {
    return {
      isPaused: this._isPaused,
      pausedByUser: this._pausedByUser,
      wasDismissed: this._wasDismissed,
      progress: this._currentProgress,
    };
  }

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

  async waitForResume(): Promise<boolean> {
    if (!this._isPaused || !this._resumePromise) {
      return true;
    }
    return await this._resumePromise;
  }

  reset() {
    this._wasDismissed = false;
    if (this._isPaused && !this._pausedByUser) {
      this.resume();
    }
  }
}

export const engineControl = new EngineController();
