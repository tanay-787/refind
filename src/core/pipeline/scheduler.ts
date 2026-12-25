/* Job Journal processing & task runner
 * - Runs foreground processing using Android Foreground Service (dataSync)
 *   via react-native-notify-kit.
 * - Optimized Sequential Flow: Processes one task at a time to minimize memory 
 *   pressure and native resource contention (best for ML Kit).
 */
import notifee, { EventType } from 'react-native-notify-kit';
import * as BackgroundTask from 'expo-background-task';
import * as TaskManager from 'expo-task-manager';
import { runNextStageExecution, runNextJobToCompletion, getJobQueueStats } from './05-runner';
import { recoveryExpiredLeases } from './03-executor';
import { 
  startSyncForegroundService, 
  updateSyncNotificationProgress, 
  showPausedSyncNotification,
  stopSyncForegroundService,
  showIndexingCompleteNotification,
  setForegroundServiceResolver,
  NOTIFICATION_ID,
  NOTIFICATION_ACTION_PAUSE,
  NOTIFICATION_ACTION_RESUME,
} from '../notifications/notifications';
import { engineControl } from './engine-control';

const JOB_JOURNAL_TASK_NAME = 'JOB_JOURNAL_RUNNER_TASK';

export interface ProcessProgressCallback {
  (current: number, total: number): void;
}

let isProcessingActive = false;

/**
 * Pure processing loop with hardware "breathing" pauses.
 * Responsible ONLY for driving stages to completion and emitting progress.
 * Does NOT start or stop the foreground service or notifications.
 */
export async function processUntilEmpty(
  maxTotal = Number.POSITIVE_INFINITY,
  batchSize = 25,
  onProgress?: ProcessProgressCallback,
): Promise<number> {
  let totalProcessed = 0;

  // 1. Recover any abandoned leases from previous crashes/kills
  await recoveryExpiredLeases();

  // 2. Fetch current queue stats to establish progress baseline
  const initialStats = await getJobQueueStats();
  const totalTarget = initialStats.total;
  let currentCompleted = initialStats.completed;

  while (totalProcessed < maxTotal) {
    // Process a sub-batch using fused job execution
    for (let i = 0; i < batchSize; i++) {
      if (engineControl.isPaused()) {
        void showPausedSyncNotification(currentCompleted, totalTarget);
        console.log('[backgroundTasks] Engine is paused, waiting for resume...');
        const shouldContinue = await engineControl.waitForResume();
        if (!shouldContinue) {
          console.log('[backgroundTasks] Paused notification was dismissed by user. Exiting loop.');
          onProgress?.(currentCompleted, totalTarget);
          return totalProcessed;
        }
        console.log('[backgroundTasks] Engine resumed, continuing loop.');
      }

      const didWork = await runNextJobToCompletion();
      if (!didWork) {
        // Queue is fully empty
        onProgress?.(currentCompleted, totalTarget);
        return totalProcessed;
      }
      totalProcessed++;
      currentCompleted++;
      onProgress?.(currentCompleted, totalTarget);
    }

    // Hardware "Breath": Pause briefly after each batch 
    // to let Native GC and the JS Event Loop catch up.
    await new Promise(resolve => setTimeout(resolve, 200));

    console.log(`[backgroundTasks] Sub-batch complete. Processed: ${totalProcessed} (${currentCompleted}/${totalTarget})`);
  }

  return totalProcessed;
}

/**
 * Orchestrates foreground processing inside an Android Foreground Service.
 * Manages the FGS lifecycle (start, progress updates, stop) around the processing loop.
 */
export async function runForegroundProcessing(
  maxTotal = Number.POSITIVE_INFINITY,
  batchSize = 25,
  onProgress?: ProcessProgressCallback,
): Promise<number> {
  if (isProcessingActive) {
    console.log('[backgroundTasks] Processing already active, skipping duplicate invocation.');
    return 0;
  }
  isProcessingActive = true;

  let processedCount = 0;

  try {
    const stats = await getJobQueueStats();
    const remaining = stats.pending + stats.running;

    if (remaining === 0) {
      console.log('[backgroundTasks] Queue has 0 pending tasks, no foreground service needed.');
      return 0;
    }

    console.log(`[backgroundTasks] Starting foreground service for ${remaining} tasks (total: ${stats.total}).`);
    engineControl.setProgress(stats.completed, stats.total);
    await startSyncForegroundService(stats.completed, stats.total);
    onProgress?.(stats.completed, stats.total);

    processedCount = await processUntilEmpty(maxTotal, batchSize, (current, total) => {
      engineControl.setProgress(current, total);
      if (engineControl.isPaused()) {
        void showPausedSyncNotification(current, total);
      } else {
        void updateSyncNotificationProgress(current, total);
      }
      onProgress?.(current, total);
    });

    // Only show completion notification when the queue is truly empty (no remaining jobs).
    const finalStats = await getJobQueueStats();
    const isTrulyComplete = finalStats.pending === 0 && finalStats.running === 0;
    if (!engineControl.wasDismissed() && isTrulyComplete) {
      engineControl.setProgress(finalStats.completed, finalStats.total);
      void updateSyncNotificationProgress(finalStats.completed, finalStats.total, true);
    }

    return processedCount;
  } finally {
    isProcessingActive = false;
    const wasDismissed = engineControl.wasDismissed();
    const finalStats = await getJobQueueStats();
    const isTrulyComplete = finalStats.pending === 0 && finalStats.running === 0;
    engineControl.reset();
    if (!wasDismissed && processedCount > 0 && isTrulyComplete) {
      await showIndexingCompleteNotification(finalStats.completed);
    } else if (!engineControl.isPausedByUser()) {
      await stopSyncForegroundService();
    }
  }
}

/**
 * Standard background pass for short-lived OS invocations.
 */
async function processOnce() {
  if (engineControl.isPaused()) {
    console.log('[backgroundTasks] Engine is paused, skipping background pass.');
    return 0;
  }

  let processed = 0;
  const MAX_EXECUTION_TIME_MS = 24 * 1000; 
  const startTime = Date.now();

  await recoveryExpiredLeases();

  while (true) {
    const elapsedMs = Date.now() - startTime;
    if (elapsedMs >= MAX_EXECUTION_TIME_MS) {
      console.log(`[backgroundTasks] Time budget exhausted (${elapsedMs}ms). Processed ${processed} items safely.`);
      break;
    }

    const didWork = await runNextStageExecution();
    if (!didWork) {
      console.log(`[backgroundTasks] Queue empty! Processed ${processed} items in ${elapsedMs}ms.`);
      break;
    }
    
    processed++;
  }

  return processed;
}

// Mirror pure engineControl pause/resume transitions into the Android notification
// (notifications are an optional observer — core engine never imports them).
try {
  let lastPaused = engineControl.isPaused();
  engineControl.subscribe((snap) => {
    if (snap.isPaused === lastPaused) return;
    lastPaused = snap.isPaused;
    if (snap.isPaused) {
      void showPausedSyncNotification(snap.progress.current, snap.progress.total);
    } else if (!snap.wasDismissed) {
      void updateSyncNotificationProgress(snap.progress.current, snap.progress.total, true);
    }
  });
} catch (err) {
  console.warn('[backgroundTasks] Failed to subscribe notification mirror:', err);
}

// Register Android Foreground Service headless task runner
try {
  notifee.registerForegroundService(() => {
    return new Promise<void>(async (resolve) => {
      setForegroundServiceResolver(resolve);
      try {
        if (!isProcessingActive) {
          console.log('[backgroundTasks] Headless Foreground Service starting processing loop...');
          await runForegroundProcessing(Number.POSITIVE_INFINITY, 25);
        }
      } catch (err) {
        console.error('[backgroundTasks] Headless Foreground Service error:', err);
      } finally {
        resolve();
      }
    });
  });
} catch (err) {
  console.warn('[backgroundTasks] Failed to register foreground service runner:', err);
}

// Register background event handler to handle headless events and action button presses
try {
  notifee.onBackgroundEvent(async ({ type, detail }) => {
    if (type === EventType.ACTION_PRESS) {
      const actionId = detail.pressAction?.id;
      if (actionId === NOTIFICATION_ACTION_PAUSE) {
        engineControl.pause();
      } else if (actionId === NOTIFICATION_ACTION_RESUME) {
        engineControl.resume();
      }
    } else if (type === EventType.DISMISSED && detail.notification?.id === NOTIFICATION_ID) {
      console.log('[backgroundTasks] Background notification dismissed by user.');
      engineControl.dismiss();
    }
  });
} catch (err) {
  console.warn('[backgroundTasks] Failed to register background event handler:', err);
}

// Register foreground event handler to handle action presses when the app is active
try {
  notifee.onForegroundEvent(({ type, detail }) => {
    if (type === EventType.ACTION_PRESS) {
      const actionId = detail.pressAction?.id;
      if (actionId === NOTIFICATION_ACTION_PAUSE) {
        engineControl.pause();
      } else if (actionId === NOTIFICATION_ACTION_RESUME) {
        engineControl.resume();
      }
    } else if (type === EventType.DISMISSED && detail.notification?.id === NOTIFICATION_ID) {
      console.log('[backgroundTasks] Foreground notification dismissed by user.');
      engineControl.dismiss();
    }
  });
} catch (err) {
  console.warn('[backgroundTasks] Failed to register foreground event handler:', err);
}

// Background task definition for periodic sync
try {
  TaskManager.defineTask(JOB_JOURNAL_TASK_NAME, async () => {
    try {
      console.log('[backgroundTasks] Starting background processing cycle...');
      const count = await processOnce(); 
      console.log(`[backgroundTasks] Background cycle finished. Processed ${count} tasks.`);
      return BackgroundTask.BackgroundTaskResult.Success;
    } catch (err) {
      console.error('JobJournal background task failed:', err);
      return BackgroundTask.BackgroundTaskResult.Failed;
    }
  });
} catch (err) {
  console.warn('Failed to define JobJournal background task:', err);
}

export async function registerJobJournalBackgroundTask() {
  // defineTask is handled at top level.
}

export async function scheduleJobJournalBackgroundTask(minimumIntervalMinutes = 15) {
  try {
    const isRegistered = await TaskManager.isTaskRegisteredAsync(JOB_JOURNAL_TASK_NAME);
    if (!isRegistered) {
      await BackgroundTask.registerTaskAsync(JOB_JOURNAL_TASK_NAME, {
        minimumInterval: minimumIntervalMinutes,
      });
    }
  } catch (err) {
    console.error('Failed to schedule JobJournal background task:', err);
  }
}

export async function unregisterJobJournalBackgroundTask() {
  try {
    const isRegistered = await TaskManager.isTaskRegisteredAsync(JOB_JOURNAL_TASK_NAME);
    if (isRegistered) {
      await BackgroundTask.unregisterTaskAsync(JOB_JOURNAL_TASK_NAME);
    }
  } catch (err) {
    console.warn('Failed to unregister JobJournal background task:', err);
  }
}

export async function processJobJournalNow(iterations = 128) {
  return await runForegroundProcessing(iterations);
}

export { JOB_JOURNAL_TASK_NAME };
