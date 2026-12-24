import { NativeModule, requireNativeModule } from 'expo';
import type { OcrResult, DetectorType } from './ExpoMlkitOcr.types';

declare class ExpoMlkitOcrNativeModule extends NativeModule {
  recognizeText(imageUri: string, detectorType?: DetectorType): Promise<OcrResult>;
  recognizeTiled(
    imageUri: string,
    maxTileWidth: number,
    overlapPx: number,
    maxScale: number,
  ): Promise<OcrResult>;
  getAvailableLanguages(): Promise<DetectorType[]>;
}

export default requireNativeModule<ExpoMlkitOcrNativeModule>('ExpoMlkitOcr');
