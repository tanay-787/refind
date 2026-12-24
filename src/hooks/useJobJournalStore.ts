import { create } from 'zustand';
import { AppState } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { count } from 'drizzle-orm';
import {
  getJobQueueStats,
  loadJobJournalScreenshotSource,
  ingestJobJournalScreenshots,
  resetFailedExecutions,
  engineControl,
  prewarmOcrEngine,
} from '@/core/jobjournal';
import { runForegroundProcessing } from '@/core/jobjournal/background-tasks';
import { JobJournalErrorCode } from '@/core/jobjournal/types';
import { getDrizzleDb } from '@/core/jobjournal/storage/database';
import { jobJournalJobs } from '@/core/jobjournal/storage/drizzle-schema';

export type EnginePhase = 'idle' | 'source' | 'intake' | 'execution';

export interface JobProgress {
  current: number;
  total: number;
}

export interface EngineCounts {
  completed: number;
  pending: number;
  failed: number;
  total: number;
}

export interface MilestoneToast {
  id: number;
  text: string;
}

export interface JobJournalState {
  phase: EnginePhase;
  hasCompletedInitialIntake: boolean;
  isSyncing: boolean;
  isProcessing: boolean;
  isPaused: boolean;
  pausedByUser: boolean;
  progress: JobProgress | null;
  counts: EngineCounts;
  milestoneToast: MilestoneToast | null;
  lastError: string | null;
  lastErrorCode: JobJournalErrorCode | null;
  db: any | null;

  sync: () => Promise<any | null>;
  process: (iterations?: number) => Promise<number>;
  pause: () => void;
  resume: () => void;
  retryFailed: () => Promise<number>;
  refreshCounts: () => Promise<EngineCounts>;
  clearMilestoneToast: () => void;
  init: () => void;
}

const FIRST_100_KEY = 'has_notified_first_100';

let engineLock = false;
let syncLock = false;
let isInitialized = false;
let toastCounter = 0;

function nextToast(text: string): MilestoneToast {
  toastCounter += 1;
  return { id: toastCounter, text };
}

export const useJobJournalStore = create<JobJournalState>((set, get) => ({
  phase: 'idle',
  hasCompletedInitialIntake: false,
  isSyncing: false,
  isProcessing: false,
  isPaused: false,
  pausedByUser: false,
  progress: null,
  counts: { completed: 0, pending: 0, failed: 0, total: 0 },
  milestoneToast: null,
  lastError: null,
  lastErrorCode: null,
  db: null,

  clearMilestoneToast: () => set({ milestoneToast: null }),

  refreshCounts: async () => {
    try {
      const stats = await getJobQueueStats();
      const counts: EngineCounts = {
        completed: stats.completed,
        pending: stats.pending + stats.running,
        failed: stats.failed,
        total: stats.total,
      };
      set({ counts });
      return counts;
    } catch (err) {
      console.warn('[JobJournalStore] Failed to refresh counts:', err);
      return get().counts;
    }
  },

  pause: () => {
    engineControl.pause(true);
    set({ milestoneToast: nextToast('Indexing paused') });
  },

  resume: () => {
    engineControl.resume();
    if (!engineLock) {
      void runEngine(set, get);
    }
  },

  init: () => {
    if (isInitialized) return;
    isInitialized = true;

    void prewarmOcrEngine();

    // Subscribe UI state directly to pure engineControl
    engineControl.subscribe((snap) => {
      set({ isPaused: snap.isPaused, pausedByUser: snap.pausedByUser });
    });

    getDrizzleDb().then(async (db) => {
      let hasCompletedInitialIntake = false;
      try {
        const countRes = await db.select({ count: count() }).from(jobJournalJobs);
        hasCompletedInitialIntake = (countRes[0]?.count ?? 0) > 0;
      } catch (err) {
        console.warn('[JobJournalStore] Failed to check initial intake status:', err);
      }
      set({ db, hasCompletedInitialIntake });
      await get().refreshCounts();
      if (!engineControl.isPausedByUser()) {
        void runEngine(set, get);
      }
    });

    AppState.addEventListener('change', (nextStatus) => {
      if (nextStatus === 'active') {
        // Respect explicit in-app pause; only auto-resume system/stale pauses.
        if (engineControl.isPaused() && !engineControl.isPausedByUser()) {
          console.log('[JobJournalStore] App active: auto-resuming non-user pause.');
          engineControl.resume();
        }
        if (!engineControl.isPausedByUser()) {
          void get().refreshCounts().then(() => runEngine(set, get));
        }
      }
    });
  },

  sync: async () => {
    if (syncLock) return null;
    syncLock = true;

    const isInitial = !get().hasCompletedInitialIntake;
    if (isInitial) {
      set({ isSyncing: true, phase: 'source', lastError: null, lastErrorCode: null });
    } else {
      set({ isSyncing: true, lastError: null, lastErrorCode: null });
    }

    try {
      const assets = await loadJobJournalScreenshotSource();
      if (isInitial) {
        set({ phase: 'intake' });
      }
      const result = await ingestJobJournalScreenshots(assets);
      set({
        hasCompletedInitialIntake: true,
        phase: engineLock ? 'execution' : 'idle',
      });
      await get().refreshCounts();
      if (!engineControl.isPausedByUser()) {
        void runEngine(set, get);
      }
      return result;
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Sync failed';
      set({
        lastError: message,
        lastErrorCode: 'IO_ERROR',
        phase: engineLock ? 'execution' : 'idle',
      });
      console.error('[JobJournalStore] Sync error:', error);
      return null;
    } finally {
      syncLock = false;
      set({ isSyncing: false });
    }
  },

  process: async (iterations = 8) => {
    if (engineLock) return 0;
    engineLock = true;
    set({ isProcessing: true, phase: 'execution' });
    try {
      return await runForegroundProcessing(iterations, 10, (current, total) => {
        const failed = get().counts.failed;
        set({
          progress: { current, total },
          counts: {
            completed: current,
            pending: Math.max(0, total - current - failed),
            failed,
            total,
          },
        });
      });
    } finally {
      engineLock = false;
      set({ isProcessing: false, phase: 'idle', progress: null });
      await get().refreshCounts();
    }
  },

  retryFailed: async () => {
    set({ lastError: null, lastErrorCode: null });
    try {
      const resetCount = await resetFailedExecutions();
      if (resetCount > 0) {
        set({ milestoneToast: nextToast(`Retrying ${resetCount} failed`) });
      }
      if (engineControl.isPausedByUser()) {
        engineControl.resume();
      }
      await get().refreshCounts();
      void runEngine(set, get);
      return resetCount;
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Retry failed';
      set({ lastError: message, lastErrorCode: 'IO_ERROR' });
      console.error('[JobJournalStore] Retry error:', error);
      return 0;
    }
  },
}));

async function runEngine(set: any, get: () => JobJournalState) {
  if (engineLock || engineControl.isPausedByUser()) return;

  const initialStats = await get().refreshCounts();
  if (initialStats.pending === 0) {
    set({ phase: 'idle', progress: null });
    return;
  }

  engineLock = true;
  set({ isProcessing: true, phase: 'execution' });

  let notifiedFirst100 = false;
  try {
    notifiedFirst100 = (await SecureStore.getItemAsync(FIRST_100_KEY)) === 'true';
  } catch {
    notifiedFirst100 = true;
  }

  let processedCount = 0;
  try {
    console.log(`[JobJournalEngine] Starting foreground processing for ${initialStats.pending} pending tasks.`);
    processedCount = await runForegroundProcessing(Number.POSITIVE_INFINITY, 10, (current, total) => {
      const failed = get().counts.failed;
      set({
        progress: { current, total },
        counts: {
          completed: current,
          pending: Math.max(0, total - current - failed),
          failed,
          total,
        },
      });

      if (!notifiedFirst100 && current >= 100 && total > 100) {
        notifiedFirst100 = true;
        void SecureStore.setItemAsync(FIRST_100_KEY, 'true').catch(() => {});
        set({ milestoneToast: nextToast('First 100 screenshots searchable — try a word') });
      }
    });
  } catch (err) {
    console.error('[JobJournalEngine] Loop error:', err);
  } finally {
    engineLock = false;
    set({ isProcessing: false, phase: 'idle', progress: null });
    const finalCounts = await get().refreshCounts();
    if (processedCount > 0 && finalCounts.pending === 0 && finalCounts.total > 0) {
      set({ milestoneToast: nextToast(`All ${finalCounts.completed.toLocaleString()} screenshots are searchable`) });
    }
  }
}
