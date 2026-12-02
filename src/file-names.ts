const extensionOfName = (name: string) => (name.includes('.') ? `.${name.split('.').pop()}` : '')

/**
 * 为一批输出文件生成互不相同的目标文件名：同名时追加像 “(1)”“(2)”
 * 这样的序号，避免批量保存时同名文件互相覆盖、静默丢失数据。
 */
export function uniqueNames(names: string[], existing: string[] = []): string[] {
  const used = new Set(existing.map((name) => name.toLowerCase()))
  return names.map((name) => {
    const base = name.replace(/\.[^/.]+$/, '')
    const extension = extensionOfName(name)
    let candidate = name
    let suffix = 1
    while (used.has(candidate.toLowerCase())) {
      candidate = `${base}(${suffix})${extension}`
      suffix += 1
    }
    used.add(candidate.toLowerCase())
    return candidate
  })
}
