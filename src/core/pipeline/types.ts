/** Lifecycle state shared by both parent jobs and individual stage executions. */
export type JobJournalStatus = 'pending' | 'running' | 'completed' | 'failed';

/** Ordered DAG stages executed for every screenshot job. */
export type JobJournalStage =
  | 'ocr'
  | 'ocr_postprocess'
  | 'index_fts';

/** Persistent record representing a single screenshot entering the pipeline. */
export type JobJournalJob = {
  id: string;
  imageUri: string;
  imageHash: string;
  status: JobJournalStatus;
  createdAt: number;
  updatedAt: number;
};

/** Lease-backed execution row tracking attempts and status for one job stage. */
export type JobJournalStageExecution = {
  id: string;
  jobId: string;
  stage: JobJournalStage;
  attempt: number;
  status: JobJournalStatus;
  leaseUntil: number | null;
  createdAt: number;
  updatedAt: number;
  lastError: string | null;
};

/** Normalized failure category surfaced to metrics and issue reporting. */
export type JobJournalErrorCode =
  | 'PRECONDITION_FAILED'
  | 'TIMEOUT'
  | 'IO_ERROR'
  | 'NOT_FOUND'
  | 'UNKNOWN';

/** Uniform outcome returned by pipeline stage runners. */
export type StageResult = {
  status: 'completed' | 'failed';
  error?: string;
  errorCode?: JobJournalErrorCode;
};
