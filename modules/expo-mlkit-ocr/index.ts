import ExpoMlkitOcrModule from './src/ExpoMlkitOcrModule';
import type { DetectorType, OcrResult } from './src/ExpoMlkitOcr.types';

export * from './src/ExpoMlkitOcr.types';

/**
 * Recognizes text from a local image file URI or remote URL.
 *
 * @param imageUri - file URI (file:///path) or remote URL (https://)
 * @param detectorType - 'latin' (default)
 */
export async function recognizeText(
  imageUri: string,
  detectorType: DetectorType = 'latin'
): Promise<OcrResult> {
  return ExpoMlkitOcrModule.recognizeText(imageUri, detectorType);
}

/**
 * Decodes a landscape image once in native memory, slices two overlapping
 * horizontal tiles, runs offline OCR on each, projects coordinates back into
 * original image space, and recycles all bitmaps immediately.
 */
export async function recognizeTiled(
  imageUri: string,
  maxTileWidth: number = 1600,
  overlapPx: number = 50,
  maxScale: number = 2.0,
): Promise<OcrResult> {
  return ExpoMlkitOcrModule.recognizeTiled(imageUri, maxTileWidth, overlapPx, maxScale);
}

/**
 * Returns the list of supported detector types / language scripts.
 */
export async function getAvailableLanguages(): Promise<DetectorType[]> {
  return ExpoMlkitOcrModule.getAvailableLanguages();
}

export default {
  recognizeText,
  recognizeTiled,
  getAvailableLanguages,
};
