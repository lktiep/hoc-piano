import { recognizePhotoScore, type PhotoScoreOptions } from './photoScore'

self.onmessage = (event: MessageEvent<{ gray: Uint8Array; width: number; height: number; options: PhotoScoreOptions }>) => {
  const { gray, width, height, options } = event.data
  try {
    self.postMessage({ notes: recognizePhotoScore(gray, width, height, options) })
  } catch (error) {
    self.postMessage({ error: (error as Error).message })
  }
}
