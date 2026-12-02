export type SaveBackend = 'browser' | 'native'

export function chooseSaveBackend(isTauri: boolean): SaveBackend {
  return isTauri ? 'native' : 'browser'
}
