import {
  Archive,
  BadgeCheck,
  ChevronDown,
  ChevronRight,
  CircleHelp,
  Download,
  FileImage,
  Gauge,
  Image as ImageIcon,
  Images,
  LayoutGrid,
  Menu,
  Moon,
  MoreHorizontal,
  Plus,
  ScanLine,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  Trash2,
  UploadCloud,
  WandSparkles,
  X,
  Zap,
} from 'lucide-react'
import { ChangeEvent, DragEvent, useEffect, useMemo, useRef, useState } from 'react'
import { version } from '../package.json'
import { useAppUpdate } from './app-update'
import { encodeInWorker } from './codec-client'
import { chooseCompressionOutput } from './compression-policy'
import { saveManyFiles, saveOneFile } from './file-save'

type OutputFormat = 'original' | 'image/jpeg' | 'image/png' | 'image/webp' | 'image/avif'
type Status = 'ready' | 'compressing' | 'done' | 'error'
type Panel = 'search' | 'help' | 'settings' | null

type ImageTask = {
  id: string
  file: File
  originalUrl: string
  outputUrl?: string
  outputBlob?: Blob
  width?: number
  height?: number
  outputWidth?: number
  outputHeight?: number
  status: Status
  keptOriginal?: boolean
  engine?: string
  error?: string
}

const FORMAT_LABELS: Record<OutputFormat, string> = {
  original: '保持原格式',
  'image/jpeg': 'JPG',
  'image/png': 'PNG',
  'image/webp': 'WebP',
  'image/avif': 'AVIF',
}

const mimeToExtension = (mime: string) => {
  if (mime === 'image/jpeg') return 'jpg'
  if (mime === 'image/webp') return 'webp'
  if (mime === 'image/avif') return 'avif'
  return 'png'
}

const humanSize = (bytes: number) => {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(bytes < 10240 ? 1 : 0)} KB`
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`
}

const outputName = (task: ImageTask) => {
  const base = task.file.name.replace(/\.[^/.]+$/, '')
  const mime = task.outputBlob?.type || task.file.type
  return `${base}-compressed.${mimeToExtension(mime)}`
}

let supportsCanvasWebP: boolean | undefined

function canEncodeWebPInCanvas() {
  if (supportsCanvasWebP === undefined) {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 1
    supportsCanvasWebP = canvas.toDataURL('image/webp').startsWith('data:image/webp;')
  }
  return supportsCanvasWebP
}

async function compressImage(
  file: File,
  format: OutputFormat,
  quality: number,
  maxDimension: number,
  neverEnlarge: boolean,
): Promise<{ blob: Blob; width: number; height: number; outputWidth: number; outputHeight: number; keptOriginal: boolean; engine: string }> {
  const bitmap = await createImageBitmap(file)
  const width = bitmap.width
  const height = bitmap.height
  const scale = maxDimension > 0 ? Math.min(1, maxDimension / Math.max(width, height)) : 1
  const outputWidth = Math.max(1, Math.round(width * scale))
  const outputHeight = Math.max(1, Math.round(height * scale))
  const canvas = document.createElement('canvas')
  canvas.width = outputWidth
  canvas.height = outputHeight
  const context = canvas.getContext('2d', { alpha: true })
  if (!context) throw new Error('当前浏览器无法创建图片画布')

  context.imageSmoothingEnabled = true
  context.imageSmoothingQuality = 'high'
  const requestedMime = format === 'original' ? file.type : format
  const mime = requestedMime === 'image/jpeg' || requestedMime === 'image/png' || requestedMime === 'image/avif'
    ? requestedMime
    : 'image/webp'
  if (mime === 'image/jpeg') {
    context.fillStyle = '#ffffff'
    context.fillRect(0, 0, outputWidth, outputHeight)
  }
  context.drawImage(bitmap, 0, 0, outputWidth, outputHeight)
  bitmap.close()

  let blob: Blob
  let engine = 'Browser WebP'
  if (mime === 'image/webp' && canEncodeWebPInCanvas()) {
    blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (value) => (value ? resolve(value) : reject(new Error('图片编码失败，请换一种输出格式'))),
        mime,
        quality / 100,
      )
    })
  } else {
    const imageData = context.getImageData(0, 0, outputWidth, outputHeight)
    const encoded = await encodeInWorker(imageData, mime, quality)
    blob = new Blob([encoded.buffer], { type: mime })
    engine = encoded.engine
  }

  const canKeepOriginal = outputWidth === width && outputHeight === height
  const choice = chooseCompressionOutput(file, blob, neverEnlarge && canKeepOriginal)
  return { blob: choice.blob, width, height, outputWidth, outputHeight, keptOriginal: choice.keptOriginal, engine }
}

function App() {
  const { status: updateStatus, checkForUpdate, installUpdate, restartApp, desktop } = useAppUpdate()
  const updateInProgress = ['downloading', 'installing', 'restarting'].includes(updateStatus.phase)
  const [tasks, setTasks] = useState<ImageTask[]>([])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [quality, setQuality] = useState(86)
  const [format, setFormat] = useState<OutputFormat>('image/webp')
  const [maxDimension, setMaxDimension] = useState(0)
  const [neverEnlarge, setNeverEnlarge] = useState(true)
  const [compare, setCompare] = useState(55)
  const [isDragging, setIsDragging] = useState(false)
  const [isBatchRunning, setIsBatchRunning] = useState(false)
  const batchRunningRef = useRef(false)
  const [formatOpen, setFormatOpen] = useState(false)
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [isDark, setIsDark] = useState(false)
  const [activePanel, setActivePanel] = useState<Panel>(null)
  const [moreOpen, setMoreOpen] = useState(false)
  const [isFavorite, setIsFavorite] = useState(false)
  const [toast, setToast] = useState<string | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const tasksRef = useRef<ImageTask[]>([])
  const toastTimerRef = useRef<number | undefined>(undefined)

  const selected = useMemo(() => tasks.find((task) => task.id === selectedId) ?? tasks[0], [tasks, selectedId])
  const completed = tasks.filter((task) => task.status === 'done' && task.outputBlob)
  const originalBytes = tasks.reduce((total, task) => total + task.file.size, 0)
  const outputBytes = completed.reduce((total, task) => total + (task.outputBlob?.size ?? 0), 0)
  const savedPercent = originalBytes && completed.length === tasks.length
    ? Math.max(0, Math.round((1 - outputBytes / originalBytes) * 100))
    : 0

  const notify = (message: string) => {
    setToast(message)
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current)
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2600)
  }

  useEffect(() => {
    tasksRef.current = tasks
  }, [tasks])

  useEffect(() => {
    return () => {
      tasksRef.current.forEach((task) => {
        URL.revokeObjectURL(task.originalUrl)
        if (task.outputUrl) URL.revokeObjectURL(task.outputUrl)
      })
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current)
    }
  }, [])

  useEffect(() => {
    const handleShortcut = (event: KeyboardEvent) => {
      if (updateInProgress) return
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setActivePanel('search')
      }
      if (event.key === 'Escape') {
        setActivePanel(null)
        setMoreOpen(false)
      }
    }
    window.addEventListener('keydown', handleShortcut)
    return () => window.removeEventListener('keydown', handleShortcut)
  }, [updateInProgress])

  const invalidateResults = () => {
    setTasks((current) => current.map((task) => {
      if (task.outputUrl) URL.revokeObjectURL(task.outputUrl)
      return { ...task, outputUrl: undefined, outputBlob: undefined, keptOriginal: undefined, engine: undefined, status: 'ready', error: undefined }
    }))
  }

  const changeQuality = (value: number) => {
    if (batchRunningRef.current) return
    setQuality(value)
    invalidateResults()
  }

  const changeFormat = (value: OutputFormat) => {
    if (batchRunningRef.current) return
    setFormat(value)
    invalidateResults()
  }

  const changeMaxDimension = (value: number) => {
    if (batchRunningRef.current) return
    setMaxDimension(value)
    invalidateResults()
  }

  const changeNeverEnlarge = () => {
    if (batchRunningRef.current) return
    setNeverEnlarge((current) => !current)
    invalidateResults()
  }

  const resetSettings = () => {
    if (batchRunningRef.current) return
    setQuality(86)
    setFormat('image/webp')
    setMaxDimension(0)
    setNeverEnlarge(true)
    invalidateResults()
  }

  const addFiles = (files: File[]) => {
    if (batchRunningRef.current) {
      notify('正在压缩，请完成后再添加图片')
      return
    }
    const validFiles = files
      .filter((file) => ['image/jpeg', 'image/png', 'image/webp', 'image/avif'].includes(file.type))
      .slice(0, Math.max(0, 20 - tasks.length))
    if (!validFiles.length) {
      notify(tasks.length >= 20 ? '单次最多处理 20 张图片' : '请选择 JPG、PNG、WebP 或 AVIF 图片')
      return
    }
    const additions = validFiles.map<ImageTask>((file) => ({
      id: `${file.name}-${file.lastModified}-${crypto.randomUUID()}`,
      file,
      originalUrl: URL.createObjectURL(file),
      status: 'ready',
    }))
    setTasks((current) => [...current, ...additions])
    setSelectedId((current) => current ?? additions[0].id)
    notify(`已添加 ${additions.length} 张图片`)
  }

  const handleFiles = (event: ChangeEvent<HTMLInputElement>) => {
    addFiles(Array.from(event.target.files ?? []))
    event.target.value = ''
  }

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault()
    setIsDragging(false)
    addFiles(Array.from(event.dataTransfer.files))
  }

  const runTask = async (id: string) => {
    const task = tasks.find((item) => item.id === id)
    if (!task) return
    setTasks((current) => current.map((item) => item.id === id ? { ...item, status: 'compressing', error: undefined } : item))
    try {
      const result = await compressImage(task.file, format, quality, maxDimension, neverEnlarge)
      const previousUrl = task.outputUrl
      const outputUrl = URL.createObjectURL(result.blob)
      if (previousUrl) URL.revokeObjectURL(previousUrl)
      setTasks((current) => current.map((item) => item.id === id ? {
        ...item,
        ...result,
        outputUrl,
        outputBlob: result.blob,
        status: 'done',
      } : item))
    } catch (error) {
      setTasks((current) => current.map((item) => item.id === id ? {
        ...item,
        status: 'error',
        error: error instanceof Error ? error.message : '压缩失败',
      } : item))
    }
  }

  const runAll = async () => {
    if (!tasks.length || batchRunningRef.current) return
    batchRunningRef.current = true
    setIsBatchRunning(true)
    setFormatOpen(false)
    try {
      for (const task of tasks) {
        await runTask(task.id)
      }
    } finally {
      batchRunningRef.current = false
      setIsBatchRunning(false)
    }
  }

  const removeTask = (id: string) => {
    if (batchRunningRef.current) return
    const target = tasks.find((task) => task.id === id)
    if (target) {
      URL.revokeObjectURL(target.originalUrl)
      if (target.outputUrl) URL.revokeObjectURL(target.outputUrl)
    }
    setTasks((current) => current.filter((task) => task.id !== id))
    if (selectedId === id) setSelectedId(null)
  }

  const clearAll = () => {
    if (batchRunningRef.current) return
    tasks.forEach((task) => {
      URL.revokeObjectURL(task.originalUrl)
      if (task.outputUrl) URL.revokeObjectURL(task.outputUrl)
    })
    setTasks([])
    setSelectedId(null)
  }

  const downloadTask = async (task: ImageTask) => {
    if (!task.outputBlob) return
    try {
      const saved = await saveOneFile({ blob: task.outputBlob, name: outputName(task) })
      notify(saved ? '图片已保存' : '已取消保存')
    } catch (error) {
      notify(error instanceof Error ? `保存失败：${error.message}` : '保存失败，请重试')
    }
  }

  const downloadAll = async () => {
    try {
      const count = await saveManyFiles(completed.map((task) => ({ blob: task.outputBlob!, name: outputName(task) })))
      notify(count ? `已保存 ${count} 张图片` : '已取消保存')
    } catch (error) {
      notify(error instanceof Error ? `保存失败：${error.message}` : '保存失败，请重试')
    }
  }

  const chooseFiles = () => fileInputRef.current?.click()

  return (
    <div className={`app-shell ${isDark ? 'theme-dark' : ''}`}>
      <aside className={`sidebar ${sidebarOpen ? 'sidebar--open' : ''}`}>
        <div className="brand">
          <div className="brand__mark"><WandSparkles size={20} strokeWidth={2.3} /></div>
          <div>
            <strong>无尘百宝箱</strong>
            <span>轻巧 · 私密 · 高效</span>
          </div>
          <button className="icon-button sidebar__close" onClick={() => setSidebarOpen(false)} aria-label="关闭菜单"><X size={18} /></button>
        </div>

        <button className="sidebar-search" onClick={() => setActivePanel('search')}>
          <Search size={17} />
          <span>搜索工具</span>
          <kbd>⌘ K</kbd>
        </button>

        <nav className="navigation">
          <p className="nav-label">工作台</p>
          <button className="nav-item" onClick={() => notify('目前已上线 1 个工具：图片压缩神器')}><LayoutGrid size={18} /><span>全部工具</span><span className="nav-count">1</span></button>
          <button className="nav-item" onClick={() => notify('最近使用：图片压缩神器')}><Sparkles size={18} /><span>最近使用</span></button>
          <button className={`nav-item ${isFavorite ? 'nav-item--favorite' : ''}`} onClick={() => { setIsFavorite((value) => !value); notify(isFavorite ? '已取消收藏' : '已加入收藏') }}><Archive size={18} /><span>我的收藏</span><span className="nav-count">{isFavorite ? 1 : 0}</span></button>

          <p className="nav-label nav-label--spaced">图片工具</p>
          <button className="nav-item nav-item--active">
            <span className="nav-icon-active"><ImageIcon size={17} /></span>
            <span>图片压缩神器</span>
            <ChevronRight className="nav-arrow" size={16} />
          </button>
          <button className="nav-item nav-item--muted" disabled><ScanLine size={18} /><span>智能抠图</span><em>即将上线</em></button>
          <button className="nav-item nav-item--muted" onClick={() => notify('请在右侧“输出格式”中直接转换图片')}><Images size={18} /><span>图片格式转换</span></button>
        </nav>

        <div className="sidebar-card">
          <div className="sidebar-card__icon"><Zap size={16} fill="currentColor" /></div>
          <div><strong>全程本地处理</strong><span>图片无需上传，更快更安全</span></div>
        </div>

        <div className="sidebar-footer">
          <button onClick={() => setActivePanel('help')}><CircleHelp size={18} /><span>使用帮助</span></button>
          <button onClick={() => setActivePanel('settings')}><Settings size={18} /><span>设置</span></button>
          <div className="avatar">尘</div>
        </div>
      </aside>

      <main className="main-area">
        <header className="topbar">
          <button className="icon-button menu-button" onClick={() => setSidebarOpen(true)} aria-label="打开菜单"><Menu size={20} /></button>
          <div className="breadcrumbs"><span>图片工具</span><ChevronRight size={14} /><strong>图片压缩神器</strong></div>
          <div className="topbar-actions">
            <span className="privacy-pill"><ShieldCheck size={15} />本地处理</span>
            <button className="icon-button" aria-label="切换主题" onClick={() => { setIsDark((value) => !value); notify(isDark ? '已切换为浅色主题' : '已切换为深色主题') }}><Moon size={18} /></button>
            <button className="icon-button" aria-label="更多" onClick={() => setMoreOpen((value) => !value)}><MoreHorizontal size={19} /></button>
            {moreOpen && <div className="more-menu">
              <button onClick={() => { setActivePanel('help'); setMoreOpen(false) }}>使用帮助</button>
              {desktop && <button onClick={() => {
                setActivePanel('settings')
                setMoreOpen(false)
                if (updateStatus.phase !== 'restart-required') void checkForUpdate()
              }}>检测更新</button>}
              <button onClick={() => { setActivePanel('settings'); setMoreOpen(false) }}>关于 · v{version}</button>
            </div>}
          </div>
        </header>

        <div className="workspace">
          <section className="hero-heading">
            <div>
              <div className="eyebrow"><span></span>IMAGE COMPRESSOR</div>
              <h1>图片压缩神器 <span><Sparkles size={23} fill="currentColor" /></span></h1>
              <p>肉眼无损地减小图片体积，为分享与存储轻装上阵。</p>
            </div>
            <div className="quality-note">
              <BadgeCheck size={24} />
              <div><strong>高保真引擎</strong><span>智能平衡画质与体积</span></div>
            </div>
          </section>

          <section className="tool-grid">
            <div
              className={`tool-main ${isDragging ? 'tool-main--dragging' : ''}`}
              onDragEnter={(event) => { event.preventDefault(); setIsDragging(true) }}
              onDragOver={(event) => { event.preventDefault(); event.dataTransfer.dropEffect = 'copy' }}
              onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node)) setIsDragging(false) }}
              onDrop={handleDrop}
            >
              {tasks.length > 0 && isDragging && <div className="global-drop-overlay"><UploadCloud size={36} /><strong>松开即可添加图片</strong><span>支持 JPG、PNG、WebP、AVIF</span></div>}
              {tasks.length === 0 ? (
                <div
                  className={`drop-zone ${isDragging ? 'drop-zone--dragging' : ''}`}
                >
                  <div className="drop-zone__glow drop-zone__glow--one"></div>
                  <div className="drop-zone__glow drop-zone__glow--two"></div>
                  <div className="upload-visual">
                    <span className="mini-file mini-file--left"><ImageIcon size={16} /></span>
                    <span className="upload-visual__main"><UploadCloud size={34} /></span>
                    <span className="mini-file mini-file--right"><Sparkles size={14} /></span>
                  </div>
                  <h2>把图片拖到这里</h2>
                  <p>或点击下方按钮，从电脑中选择图片</p>
                  <button className="primary-button" onClick={chooseFiles}><Plus size={18} />选择图片</button>
                  <div className="drop-zone__meta">
                    <span>支持 JPG、PNG、WebP、AVIF</span><i></i><span>单次最多 20 张</span><i></i><span>图片不离开本机</span>
                  </div>
                </div>
              ) : (
                <div className="task-panel">
                  <div className="preview-card">
                    <div className="preview-toolbar">
                      <div>
                        <span className="status-dot"></span>
                        <strong>{selected?.file.name}</strong>
                        <span>{selected ? humanSize(selected.file.size) : ''}</span>
                      </div>
                      <button className="secondary-button secondary-button--small" disabled={isBatchRunning} onClick={chooseFiles}><Plus size={16} />继续添加</button>
                    </div>
                    {selected && (
                      <div className="comparison" style={{ '--compare': `${compare}%` } as React.CSSProperties}>
                        <img src={selected.originalUrl} alt="压缩前预览" />
                        {selected.outputUrl && (
                          <div className="comparison__after"><img src={selected.outputUrl} alt="压缩后预览" /></div>
                        )}
                        {selected.outputUrl && (
                          <>
                            <div className="comparison__line"><span><ChevronRight size={13} /></span></div>
                            <input aria-label="前后对比" type="range" min="2" max="98" value={compare} onChange={(event) => setCompare(Number(event.target.value))} />
                          </>
                        )}
                        <span className="comparison__label comparison__label--before">原图</span>
                        {selected.outputUrl && <span className="comparison__label comparison__label--after">压缩后</span>}
                        {selected.status === 'compressing' && <div className="preview-loading"><span></span><p>正在精细压缩…</p></div>}
                      </div>
                    )}
                  </div>

                  <div className="task-list-header">
                    <div><strong>处理队列</strong><span>{tasks.length} 张图片</span></div>
                    <button disabled={isBatchRunning} onClick={clearAll}><Trash2 size={15} />清空</button>
                  </div>
                  <div className="task-list">
                    {tasks.map((task) => {
                      const saved = task.outputBlob ? Math.round((1 - task.outputBlob.size / task.file.size) * 100) : 0
                      return (
                        <button className={`task-row ${selected?.id === task.id ? 'task-row--active' : ''}`} key={task.id} onClick={() => setSelectedId(task.id)}>
                          <img src={task.originalUrl} alt="" />
                          <span className="task-row__info"><strong>{task.file.name}</strong><small>{humanSize(task.file.size)}{task.outputBlob ? ` → ${humanSize(task.outputBlob.size)} · ${task.keptOriginal ? '原图' : task.engine}` : ''}</small></span>
                          <span className={`task-state task-state--${task.status}`}>
                            {task.status === 'ready' && '待处理'}
                            {task.status === 'compressing' && '压缩中'}
                            {task.status === 'done' && (task.keptOriginal ? '已是最优' : saved > 0 ? `-${saved}%` : '已完成')}
                            {task.status === 'error' && '失败'}
                          </span>
                          {task.outputUrl && <span className="row-icon" onClick={(event) => { event.stopPropagation(); downloadTask(task) }}><Download size={16} /></span>}
                          {!isBatchRunning && <span className="row-icon row-icon--danger" onClick={(event) => { event.stopPropagation(); removeTask(task.id) }}><X size={16} /></span>}
                        </button>
                      )
                    })}
                  </div>
                </div>
              )}
            </div>

            <aside className="settings-panel">
              <fieldset disabled={isBatchRunning} style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
              <div className="settings-title"><div><Gauge size={18} /><strong>压缩设置</strong></div><button onClick={resetSettings}>恢复默认</button></div>

              <div className="setting-group">
                <div className="setting-label"><label>压缩质量</label><span className="quality-value">{quality}%</span></div>
                <input className="quality-slider" type="range" min="35" max="100" value={quality} onChange={(event) => changeQuality(Number(event.target.value))} style={{ '--progress': `${(quality - 35) / 65 * 100}%` } as React.CSSProperties} />
                <div className="slider-labels"><span>更小体积</span><span>更高画质</span></div>
                <div className="quality-scale"><span>轻巧</span><span className={quality >= 72 && quality < 93 ? 'active' : ''}>推荐</span><span>无损</span></div>
              </div>

              <div className="setting-group">
                <label className="plain-label">输出格式</label>
                <div className="select-control" aria-disabled={isBatchRunning} onClick={() => { if (!batchRunningRef.current) setFormatOpen((open) => !open) }}>
                  <div><FileImage size={18} /><span>{FORMAT_LABELS[format]}</span></div><ChevronDown size={17} />
                  {formatOpen && (
                    <div className="select-menu">
                      {(Object.keys(FORMAT_LABELS) as OutputFormat[]).map((value) => (
                        <button className={format === value ? 'selected' : ''} key={value} onClick={(event) => { event.stopPropagation(); changeFormat(value); setFormatOpen(false) }}>{FORMAT_LABELS[value]}{format === value && <BadgeCheck size={15} />}</button>
                      ))}
                    </div>
                  )}
                </div>
                <p className="setting-hint"><Sparkles size={13} />{format === 'image/png' ? 'PNG 使用 OxiPNG 做无损优化，质量滑杆不生效' : format === 'image/jpeg' ? 'JPG 使用 MozJPEG 渐进式高保真编码' : format === 'image/avif' ? 'AVIF 使用 libavif，压缩率高但处理时间更长' : format === 'image/webp' ? 'WebP 通常能在保留画质的同时获得更小体积' : neverEnlarge ? '保持原格式，并在结果变大时保留原图' : '将按照原图格式重新编码'}</p>
              </div>

              <div className="setting-group">
                <div className="setting-label"><label>最大边长</label><span>可选</span></div>
                <div className="size-options">
                  {[0, 1920, 1280].map((value) => <button key={value} className={maxDimension === value ? 'active' : ''} onClick={() => changeMaxDimension(value)}>{value === 0 ? '不缩放' : `${value}px`}</button>)}
                </div>
              </div>

              <button className="smart-setting" role="switch" aria-checked={neverEnlarge} onClick={changeNeverEnlarge}>
                <div><strong>智能保底</strong><span>结果不变小时保留原图</span></div>
                <i className={neverEnlarge ? 'active' : ''}><b></b></i>
              </button>

              </fieldset>
              {isBatchRunning && <p className="setting-hint">压缩期间暂时锁定设置和队列，完成后可修改。</p>}
              <div className="local-notice"><ShieldCheck size={18} /><div><strong>隐私保护已开启</strong><span>所有处理均在你的浏览器内完成</span></div></div>

              {tasks.length > 0 && (
                <div className="result-summary">
                  <div><span>原始体积</span><strong>{humanSize(originalBytes)}</strong></div>
                  <div><span>压缩后</span><strong>{completed.length ? humanSize(outputBytes) : '—'}</strong></div>
                  {completed.length === tasks.length && <div className="saved-badge"><Zap size={14} fill="currentColor" />{savedPercent > 0 ? `节省 ${savedPercent}% 空间` : completed.some((task) => task.keptOriginal) ? '已保留原图，没有变大' : '已完成格式转换'}</div>}
                </div>
              )}

              {completed.length === tasks.length && completed.length > 0 ? (
                <button className="compress-button compress-button--download" onClick={downloadAll}><Download size={18} />下载全部图片<span>{completed.length}</span></button>
              ) : (
                <button className="compress-button" onClick={runAll} disabled={!tasks.length || isBatchRunning}>
                  {isBatchRunning ? <><span className="button-spinner"></span>正在压缩…</> : <><Sparkles size={18} fill="currentColor" />开始压缩{tasks.length ? ` · ${tasks.length} 张` : ''}</>}
                </button>
              )}
              <p className="settings-footnote">推荐设置适合大多数照片与网页图片</p>
            </aside>
          </section>
        </div>

        <input ref={fileInputRef} disabled={isBatchRunning} className="visually-hidden" type="file" accept="image/jpeg,image/png,image/webp,image/avif" multiple onChange={handleFiles} />

        {toast && <div className="toast-message"><BadgeCheck size={17} />{toast}</div>}

        {activePanel && (
          <div className="modal-backdrop" role="presentation" onMouseDown={() => { if (!updateInProgress) setActivePanel(null) }}>
            <section className="app-modal" role="dialog" aria-modal="true" aria-label={activePanel === 'search' ? '搜索工具' : activePanel === 'help' ? '使用帮助' : '应用设置'} onMouseDown={(event) => event.stopPropagation()}>
              <div className="app-modal__header">
                <div><span className="app-modal__icon">{activePanel === 'search' ? <Search size={18} /> : activePanel === 'help' ? <CircleHelp size={18} /> : <Settings size={18} />}</span><strong>{activePanel === 'search' ? '搜索工具' : activePanel === 'help' ? '使用帮助' : '应用设置'}</strong></div>
                <button className="icon-button" disabled={updateInProgress} onClick={() => setActivePanel(null)} aria-label="关闭"><X size={18} /></button>
              </div>
              {activePanel === 'search' && <div className="modal-content"><div className="modal-search"><Search size={17} /><input autoFocus placeholder="搜索百宝箱里的工具…" /></div><button className="tool-result" onClick={() => setActivePanel(null)}><span><ImageIcon size={18} /></span><div><strong>图片压缩神器</strong><small>压缩、调整尺寸、转换格式</small></div><em>已上线</em></button></div>}
              {activePanel === 'help' && <div className="modal-content help-steps"><p><b>1</b><span><strong>添加图片</strong><small>点击“选择图片”，或把图片拖进中间区域。</small></span></p><p><b>2</b><span><strong>选择参数</strong><small>设置质量、输出格式和最大边长，然后开始压缩。</small></span></p><p><b>3</b><span><strong>保存结果</strong><small>桌面版会打开系统保存窗口；批量保存时请选择文件夹。</small></span></p></div>}
              {activePanel === 'settings' && (
                <div className="modal-content app-settings">
                  <button onClick={() => setIsDark((value) => !value)}>
                    <span><Moon size={17} /><div><strong>深色主题</strong><small>切换应用外观</small></div></span>
                    <i className={isDark ? 'active' : ''}><b></b></i>
                  </button>
                  <div>
                    <span><ShieldCheck size={17} /></span>
                    <p><strong>本地隐私模式</strong><small>图片只在本机处理，不上传服务器</small></p>
                    <em>已开启</em>
                  </div>
                  <div className="app-version">
                    <span><BadgeCheck size={17} /></span>
                    <p><strong>当前版本</strong><small>无尘百宝箱 v{version}</small></p>
                    {desktop && !updateInProgress && updateStatus.phase !== 'available' && updateStatus.phase !== 'restart-required' && (
                      <button className="secondary-button" disabled={updateStatus.phase === 'checking'} onClick={checkForUpdate}>
                        {updateStatus.phase === 'checking' ? '正在检测…' : '检测更新'}
                      </button>
                    )}
                  </div>
                  <section className="app-update" aria-live="polite">
                    {updateStatus.phase === 'current' && <p>当前已是最新版本。</p>}
                    {updateStatus.phase === 'check-failed' && <p>暂时无法获取更新。请检查网络连接后重试。</p>}
                    {updateStatus.phase === 'available' && <>
                      <strong>发现新版本 v{updateStatus.version}</strong>
                      {updateStatus.notes && <p className="app-update__notes">{updateStatus.notes}</p>}
                      {isBatchRunning && <p>图片正在压缩，完成后即可安装。</p>}
                      {tasks.length > 0 && <p>更新重启会清空图片队列，请先保存需要的结果。</p>}
                      {updateStatus.installFailed && <p>更新未能安装。请检查网络，并确认应用已安装到本机磁盘后重试。</p>}
                      <button className="secondary-button" disabled={isBatchRunning} onClick={installUpdate}>
                        {updateStatus.installFailed ? '重试安装' : '安装并重启'}
                      </button>
                    </>}
                    {updateStatus.phase === 'downloading' && <>
                      <p>正在下载更新{updateStatus.percent === undefined ? '…' : ` ${updateStatus.percent}%`}</p>
                      <progress max={100} value={updateStatus.percent} aria-label="更新下载进度" />
                    </>}
                    {updateStatus.phase === 'installing' && <p>正在验证并安装更新…</p>}
                    {updateStatus.phase === 'restarting' && <p>正在重启应用…</p>}
                    {updateStatus.phase === 'restart-required' && <>
                      <p>更新已安装。请重启应用以使用新版本。</p>
                      <button className="secondary-button" onClick={restartApp}>重启应用</button>
                    </>}
                  </section>
                </div>
              )}
            </section>
          </div>
        )}
      </main>
    </div>
  )
}

export default App
