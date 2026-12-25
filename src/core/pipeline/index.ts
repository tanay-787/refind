export {
  loadJobJournalScreenshotSource,
  watchJobJournalScreenshotSource
} from './01-source';
export {
  ingestJobJournalScreenshots, syncJobJournalScreenshots,
  watchJobJournalIntake, type JobJournalIntakeResult
} from './02-intake';

export {
  resetFailedExecutions
} from './03-executor';
export {
  getExecutorStats, getJobQueueStats, runNextStageExecution, runNextJobToCompletion
} from './05-runner';
export {
  registerJobJournalBackgroundTask,
  scheduleJobJournalBackgroundTask,
  unregisterJobJournalBackgroundTask,
  processUntilEmpty,
  runForegroundProcessing,
  processJobJournalNow,
} from './scheduler';
export {
  setupNotificationChannel,
  ensureNotificationPermission,
  startDiscoveryNotification,
  startSyncForegroundService,
  updateSyncNotificationProgress,
  showPausedSyncNotification,
  showIndexingCompleteNotification,
  stopSyncForegroundService,
  NOTIFICATION_ACTION_PAUSE,
  NOTIFICATION_ACTION_RESUME,
} from '../notifications/notifications';
export { engineControl, EngineController } from './engine-control';
export { prewarmOcrEngine } from './stages/01-ocr.stage';
export { getJobJournalDatabase, getJobJournalVecStatus, initializeJobJournalDatabase } from '../db/database';
export { JOB_JOURNAL_SCHEMA, JOB_JOURNAL_VEC_SCHEMA } from '../db/schema';

export type {
  JobJournalJob,
  JobJournalStage,
  JobJournalStageExecution,
  JobJournalStatus,
} from './types';

export { parseStageLastError } from '../utils/error';
