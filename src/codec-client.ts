import type { WasmMime } from './wasm-codecs'

type PendingEncode = {
  resolve: (value: { buffer: ArrayBuffer; engine: string }) => void
  reject: (reason: Error) => void
}

let worker: Worker | undefined
const pending = new Map<string, PendingEncode>()

function resetWorker(error: Error) {
  worker?.terminate()
  worker = undefined
  pending.forEach(({ reject }) => reject(error))
  pending.clear()
}

function getWorker() {
  if (worker) return worker
  worker = new Worker(new URL('./codec-worker.ts', import.meta.url), { type: 'module' })
  worker.onmessage = (event: MessageEvent<{ id: string; buffer?: ArrayBuffer; engine?: string; error?: string }>) => {
    const request = pending.get(event.data.id)
    if (!request) return
    pending.delete(event.data.id)
    if (event.data.error || !event.data.buffer || !event.data.engine) {
      request.reject(new Error(event.data.error || 'WASM encoder returned no result'))
      return
    }
    request.resolve({ buffer: event.data.buffer, engine: event.data.engine })
  }
  worker.onerror = (event) => {
    resetWorker(new Error(event.message || 'WASM encoder worker failed'))
  }
  worker.onmessageerror = () => resetWorker(new Error('WASM encoder response could not be read'))
  return worker
}

export function encodeInWorker(imageData: ImageData, mime: WasmMime, quality: number) {
  return new Promise<{ buffer: ArrayBuffer; engine: string }>((resolve, reject) => {
    const id = crypto.randomUUID()
    pending.set(id, { resolve, reject })
    try {
      getWorker().postMessage({ id, imageData, mime, quality }, [imageData.data.buffer])
    } catch (error) {
      pending.delete(id)
      reject(error instanceof Error ? error : new Error(String(error)))
    }
  })
}
