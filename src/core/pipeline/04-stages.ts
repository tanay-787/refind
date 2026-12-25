/** Barrel re-exporting all 3 executable pipeline stages and their result types. */
export { runOcrStage, getOcrResult, type OcrResult, type OcrBlock } from './stages/01-ocr.stage';

export { runOcrPostprocessStage, getOcrPostprocessed, type OcrPostprocessedResult } from './stages/02-ocr_postprocess.stage';

export { runIndexFtsStage } from './stages/03-index_fts.stage';
