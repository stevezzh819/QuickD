import { createContext, useContext, useState, type ReactNode } from 'react'

export type Lang = 'en' | 'zh'

// ── Translation strings ───────────────────────────────────────────────────────

interface Strings {
  // FolderSelector
  appName: string
  tagline: string
  selectFolder: string
  dragDrop: string
  dropHere: string
  noImages: string
  failedRead: string
  // ImageViewer — badges
  badgeKept: string
  badgeDelete: string
  // ImageViewer — buttons
  prev: string
  next: string
  keep: string
  del: string
  undo: string
  // ImageViewer — done screen
  allDone: string
  keptAndDeleted: (kept: number, deleted: number) => string
  undoLast: string
  reviewDelete: string
  // SummaryScreen
  reviewDeletions: string
  keptWillDelete: (kept: number, deleted: number) => string
  timeSavedLabel: string
  timeSpentLabel: string
  timeSavedNote: string
  statKept: string
  statDeleting: string
  statTotal: string
  filesToDelete: string
  nothingToDelete: string
  back: string
  moveToTrash: (n: number) => string
  movingToTrash: string
  movedToTrash: (n: number) => string
  imagesKept: (n: number) => string
  startOver: string
  // AiPromptModal
  aiModalTitle: string
  aiModalBody: (n: number) => string
  aiSensitivityLabel: string
  aiSensLow: string
  aiSensLowDesc: string
  aiSensMedium: string
  aiSensMediumDesc: string
  aiSensHigh: string
  aiSensHighDesc: string
  aiSkip: string
  aiScan: string
  aiDisclaimerInternet: string
  aiDisclaimerWindows: string
  // SD card import
  sdImportTitle: string
  sdImportBody: string
  sdImportCardLabel: string
  sdImportEventLabel: string
  sdImportEventPlaceholder: string
  sdImportDestinationLabel: string
  sdImportChoose: string
  sdImportNo: string
  sdImportYes: string
  sdImportImporting: string
  sdImportProgress: (copied: number, total: number) => string
  sdImportCounts: (jpeg: number, raw: number, video: number) => string
  sdImportNoJpegs: string
  sdImportFailed: string
}

const T: Record<Lang, Strings> = {
  en: {
    appName: 'QuickD',
    tagline: 'Fast image culling for photographers',
    selectFolder: 'Select a folder',
    dragDrop: 'or drag & drop a folder',
    dropHere: 'Drop folder here',
    noImages: 'No supported images found in this folder.',
    failedRead: 'Failed to read folder.',
    badgeKept: '✓ KEPT',
    badgeDelete: '✕ DELETE',
    prev: 'Prev',
    next: 'Next',
    keep: 'Keep',
    del: 'Delete',
    undo: 'Undo',
    allDone: 'All done',
    keptAndDeleted: (k, d) => `${k} kept · ${d} marked for deletion`,
    undoLast: '← Undo last',
    reviewDelete: 'Review & Delete →',
    reviewDeletions: 'Review deletions',
    keptWillDelete: (k, d) => `${k} kept · ${d} will be moved to Trash`,
    timeSavedLabel: 'Estimated time saved',
    timeSpentLabel: 'Finished in',
    timeSavedNote: 'Compared with a 3s/photo manual review estimate',
    statKept: 'Kept',
    statDeleting: 'Deleting',
    statTotal: 'Total',
    filesToDelete: 'Files to delete',
    nothingToDelete: 'Nothing to delete — all images kept',
    back: '← Back',
    moveToTrash: (n) => `Move ${n} file${n !== 1 ? 's' : ''} to Trash`,
    movingToTrash: 'Moving to Trash…',
    movedToTrash: (n) => `${n} file${n !== 1 ? 's' : ''} moved to Trash`,
    imagesKept: (n) => `${n} image${n !== 1 ? 's' : ''} kept`,
    startOver: '← Start over',
    aiModalTitle: 'AI Quality Scan',
    aiModalBody: (n) => `QuickD can scan your ${n} photo${n !== 1 ? 's' : ''} for closed eyes, exposure failures, black or white frames, and obvious composition issues — before you start culling.`,
    aiSensitivityLabel: 'Detection Sensitivity',
    aiSensLow: 'Low',
    aiSensLowDesc: 'Flags only the clearest technical rejects. Fewest false positives.',
    aiSensMedium: 'Medium',
    aiSensMediumDesc: 'Flags clear quality issues while staying conservative. Recommended.',
    aiSensHigh: 'High',
    aiSensHighDesc: 'Flags more borderline exposure and composition issues for stricter culls.',
    aiSkip: 'Skip',
    aiScan: 'Scan Photos →',
    aiDisclaimerInternet: 'Requires internet on first use to download the face AI model (~30 MB). Subsequent scans work offline.',
    aiDisclaimerWindows: 'Windows users: RAW file scanning unavailable (JPEG only).',
    sdImportTitle: 'SD Card detected',
    sdImportBody: 'Would you like to import the images and create a working folder?',
    sdImportCardLabel: 'Card',
    sdImportEventLabel: 'Event name',
    sdImportEventPlaceholder: 'EventName',
    sdImportDestinationLabel: 'Location',
    sdImportChoose: 'Choose',
    sdImportNo: 'No',
    sdImportYes: 'Yes',
    sdImportImporting: 'Importing…',
    sdImportProgress: (copied, total) => `${copied} of ${total} files copied`,
    sdImportCounts: (jpeg, raw, video) => `${jpeg} JPEG · ${raw} RAW · ${video} video`,
    sdImportNoJpegs: 'Import completed, but no JPEG files were imported.',
    sdImportFailed: 'Failed to import from SD card.',
  },
  zh: {
    appName: '快点儿',
    tagline: '摄影师快速筛图工具',
    selectFolder: '选择文件夹',
    dragDrop: '或将文件夹拖放至此',
    dropHere: '松开以加载文件夹',
    noImages: '该文件夹中未找到支持的图片',
    failedRead: '无法读取文件夹',
    badgeKept: '✓ 保留',
    badgeDelete: '✕ 删除',
    prev: '上一张',
    next: '下一张',
    keep: '保留',
    del: '删除',
    undo: '撤销',
    allDone: '全部完成',
    keptAndDeleted: (k, d) => `已保留 ${k} 张 · 标记删除 ${d} 张`,
    undoLast: '← 撤销',
    reviewDelete: '确认删除 →',
    reviewDeletions: '确认删除',
    keptWillDelete: (k, d) => `${k} 张保留 · ${d} 张将移入废纸篓`,
    timeSavedLabel: '预计节省时间',
    timeSpentLabel: '实际用时',
    timeSavedNote: '按每张 3 秒人工筛选估算',
    statKept: '保留',
    statDeleting: '删除',
    statTotal: '总计',
    filesToDelete: '待删除文件',
    nothingToDelete: '无需删除 — 所有图片均已保留',
    back: '← 返回',
    moveToTrash: (n) => `将 ${n} 个文件移入废纸篓`,
    movingToTrash: '正在移入废纸篓…',
    movedToTrash: (n) => `${n} 个文件已移入废纸篓`,
    imagesKept: (n) => `已保留 ${n} 张图片`,
    startOver: '← 重新开始',
    aiModalTitle: 'AI 质量扫描',
    aiModalBody: (n) => `QuickD 将扫描您的 ${n} 张照片，自动识别闭眼、曝光失败、全黑/全白画面和明显构图问题，并在筛图前标记供您审核。`,
    aiSensitivityLabel: '检测灵敏度',
    aiSensLow: '低',
    aiSensLowDesc: '仅标记最明显的技术废片，误检率最低。',
    aiSensMedium: '中',
    aiSensMediumDesc: '较保守地标记明确质量问题，推荐使用。',
    aiSensHigh: '高',
    aiSensHighDesc: '更严格地标记边缘曝光和构图问题。',
    aiSkip: '跳过',
    aiScan: '开始扫描 →',
    aiDisclaimerInternet: '首次使用需联网下载人脸 AI 模型（约 30 MB），后续扫描可离线进行。',
    aiDisclaimerWindows: 'Windows 用户：暂不支持 RAW 文件扫描（仅限 JPEG）。',
    sdImportTitle: '检测到 SD 卡',
    sdImportBody: '是否导入图片并创建工作文件夹？',
    sdImportCardLabel: '存储卡',
    sdImportEventLabel: '活动名称',
    sdImportEventPlaceholder: 'EventName',
    sdImportDestinationLabel: '位置',
    sdImportChoose: '选择',
    sdImportNo: '否',
    sdImportYes: '是',
    sdImportImporting: '正在导入…',
    sdImportProgress: (copied, total) => `已复制 ${copied} / ${total} 个文件`,
    sdImportCounts: (jpeg, raw, video) => `${jpeg} JPEG · ${raw} RAW · ${video} 视频`,
    sdImportNoJpegs: '导入完成，但没有导入 JPEG 文件。',
    sdImportFailed: '无法从 SD 卡导入。',
  },
}

// ── Context ───────────────────────────────────────────────────────────────────

interface LangCtx {
  lang: Lang
  setLang: (l: Lang) => void
}

const LangContext = createContext<LangCtx>({ lang: 'en', setLang: () => {} })

export function LangProvider({ children }: { children: ReactNode }): JSX.Element {
  const [lang, setLangState] = useState<Lang>(
    () => (localStorage.getItem('quickd-lang') as Lang) || 'en'
  )
  const setLang = (l: Lang): void => {
    setLangState(l)
    localStorage.setItem('quickd-lang', l)
  }
  return <LangContext.Provider value={{ lang, setLang }}>{children}</LangContext.Provider>
}

export function useLang(): LangCtx {
  return useContext(LangContext)
}

export function useT(): Strings {
  const { lang } = useLang()
  return T[lang]
}
