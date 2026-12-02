import { encodeWithWasm, type WasmMime } from './wasm-codecs'

type EncodeRequest = {
  id: string
  imageData: ImageData
  mime: WasmMime
  quality: number
}

type EncodeResponse = {
  id: string
  buffer?: ArrayBuffer
  engine?: string
  error?: string
}

const workerScope = self as unknown as {
  onmessage: ((event: MessageEvent<EncodeRequest>) => void) | null
  postMessage: (message: EncodeResponse, transfer?: Transferable[]) => void
}

workerScope.onmessage = async ({ data }) => {
  try {
    const result = await encodeWithWasm(data.imageData, data.mime, data.quality)
    workerScope.postMessage({ id: data.id, ...result }, [result.buffer])
  } catch (error) {
    workerScope.postMessage({
      id: data.id,
      error: error instanceof Error ? error.message : 'WASM encoding failed',
    })
  }
}
