export type WasmMime = 'image/jpeg' | 'image/png' | 'image/avif' | 'image/webp'

export type WasmEncodeResult = {
  buffer: ArrayBuffer
  engine: 'MozJPEG' | 'OxiPNG' | 'libavif' | 'libwebp'
}

export async function encodeWithWasm(
  imageData: ImageData,
  mime: WasmMime,
  quality: number,
): Promise<WasmEncodeResult> {
  if (mime === 'image/jpeg') {
    const { default: encode } = await import('@jsquash/jpeg/encode.js')
    const buffer = await encode(imageData, {
      quality,
      chroma_quality: quality,
      progressive: true,
      optimize_coding: true,
      trellis_multipass: quality >= 90,
    })
    return { buffer, engine: 'MozJPEG' }
  }

  if (mime === 'image/png') {
    const [{ default: encode }, { default: optimise }] = await Promise.all([
      import('@jsquash/png/encode.js'),
      import('@jsquash/oxipng/optimise.js'),
    ])
    const png = await encode(imageData)
    const buffer = await optimise(png, {
      level: 3,
      interlace: false,
      optimiseAlpha: true,
    })
    return { buffer, engine: 'OxiPNG' }
  }

  if (mime === 'image/webp') {
    const { default: encode } = await import('@jsquash/webp/encode.js')
    const buffer = await encode(imageData, { quality })
    return { buffer, engine: 'libwebp' }
  }

  const { default: encode } = await import('@jsquash/avif/encode.js')
  const buffer = await encode(imageData, {
    quality,
    qualityAlpha: Math.min(100, quality + 5),
    speed: quality >= 90 ? 4 : 6,
    subsample: quality >= 90 ? 3 : 1,
    sharpness: 1,
  })
  return { buffer, engine: 'libavif' }
}
