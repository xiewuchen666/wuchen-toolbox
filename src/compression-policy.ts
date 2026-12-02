export type CompressionChoice = {
  blob: Blob
  keptOriginal: boolean
}

export function chooseCompressionOutput(
  original: Blob,
  encoded: Blob,
  neverEnlarge: boolean,
): CompressionChoice {
  if (neverEnlarge && encoded.size >= original.size) {
    return { blob: original, keptOriginal: true }
  }
  return { blob: encoded, keptOriginal: false }
}
