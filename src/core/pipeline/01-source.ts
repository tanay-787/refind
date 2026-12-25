import * as MediaLibrary from 'expo-media-library/legacy';

import { loadScreenshotAssets, watchScreenshotAssets } from '@/core/screenshots/utils';

/** Raw screenshot asset shape returned by MediaStore discovery. */
export type JobJournalScreenshotSource = MediaLibrary.Asset;

/** Fetches all screenshot assets currently visible in the device library. */
export async function loadJobJournalScreenshotSource() {
  return loadScreenshotAssets();
}

/** Subscribes to new screenshot additions and forwards the refreshed asset list. */
export async function watchJobJournalScreenshotSource(
  onChange: (assets: JobJournalScreenshotSource[]) => void | Promise<void>,
  onError: (cause: unknown) => void,
) {
  return watchScreenshotAssets(onChange, onError);
}
