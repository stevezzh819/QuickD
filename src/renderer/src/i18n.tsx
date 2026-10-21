import { createContext, useContext, useState, type ReactNode } from 'react'
import type { AiIssueType, ScanStatus } from './ai/types'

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
  noPreview: string
  supportCta: string
  back: string
  moveToTrash: (n: number) => string
  movingToTrash: string
  movedToTrash: (n: number) => string
  partiallyMovedToTrash: (moved: number, total: number) => string
  failedToMoveToTrash: (failed: number, total: number) => string
  deleteFailuresIntro: string
  failedFiles: string
  acknowledgeFailures: string
  imagesKept: (n: number) => string
  startOver: string
  retryDelete: string
  unknownFileError: string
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
  // AiScanningScreen
  aiScanStatus: Partial<Record<ScanStatus, string>>
  aiScanPreparing: string
  aiScanCachedModel: string
  aiScanRawPreviewSkipped: string
  aiScanBadge: string
  aiScanCancel: string
  // AiReviewScreen
  aiReviewBadge: string
  aiReviewTitle: string
  aiReviewPartial: string
  aiReviewNoIssuesSummary: (total: number) => string
  aiReviewIssuesSummary: (findings: number, total: number) => string
  aiReviewNoFaceNote: (count: number) => string
  aiReviewSkippedNote: (count: number) => string
  aiReviewInstruction: string
  aiReviewScanErrorsTitle: string
  aiReviewScanErrorMessage: (message: string) => string
  aiReviewStatFlagged: string
  aiReviewStatCleared: string
  aiReviewStatWillMark: string
  aiReviewStatDecoded: string
  aiReviewStatFailed: string
  aiReviewGridTitle: string
  aiReviewOkBadge: string
  aiReviewViewFullSize: string
  aiReviewEmptyTitle: string
  aiReviewEmptyBody: string
  aiReviewRescan: string
  aiReviewStartCulling: string
  aiReviewMarkAndStart: (count: number) => string
  aiReviewLightboxHint: string
  aiIssueLabel: Record<AiIssueType, string>
  aiIssueDescription: Record<AiIssueType, string>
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
    noPreview: 'No preview',
    supportCta: 'Buy me a coffee',
    back: '← Back',
    moveToTrash: (n) => `Move ${n} file${n !== 1 ? 's' : ''} to Trash`,
    movingToTrash: 'Moving to Trash…',
    movedToTrash: (n) => `${n} file${n !== 1 ? 's' : ''} moved to Trash`,
    partiallyMovedToTrash: (moved, total) => `${moved} of ${total} files moved to Trash`,
    failedToMoveToTrash: (failed, total) => `${failed} of ${total} files could not be moved to Trash`,
    deleteFailuresIntro: 'Some files could not be moved to Trash. Fix the issue and retry.',
    failedFiles: 'Failed files',
    acknowledgeFailures: 'Acknowledge failures',
    imagesKept: (n) => `${n} image${n !== 1 ? 's' : ''} kept`,
    startOver: '← Start over',
    retryDelete: 'Retry failed items',
    unknownFileError: 'Unknown file error',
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
    aiScanStatus: {
      'downloading-model': 'Downloading AI Model…',
      'loading-model': 'Loading AI Model…',
      scanning: 'Scanning Image Quality…',
    },
    aiScanPreparing: 'Preparing…',
    aiScanCachedModel: 'This only happens once — model is cached for offline use.',
    aiScanRawPreviewSkipped: 'RAW preview skipped during scan',
    aiScanBadge: 'AI SCAN',
    aiScanCancel: 'Cancel',
    aiReviewBadge: 'AI',
    aiReviewTitle: 'AI Quality Scan Results',
    aiReviewPartial: 'Partial',
    aiReviewNoIssuesSummary: (total) => `No quality issues found across ${total} scanned photo${total !== 1 ? 's' : ''}.`,
    aiReviewIssuesSummary: (findings, total) => `Found ${findings} photo${findings !== 1 ? 's' : ''} with likely quality issues out of ${total} scanned.`,
    aiReviewNoFaceNote: (count) => `${count} photo${count !== 1 ? 's' : ''} had no detectable face; exposure and sharpness checks still ran.`,
    aiReviewSkippedNote: (count) => `${count} photo${count !== 1 ? 's' : ''} could not be decoded for AI scanning.`,
    aiReviewInstruction: 'Click any photo to clear it if the AI finding is not a reject.',
    aiReviewScanErrorsTitle: 'Scan warnings',
    aiReviewScanErrorMessage: (message) => message,
    aiReviewStatFlagged: 'AI Flagged',
    aiReviewStatCleared: 'Cleared by you',
    aiReviewStatWillMark: 'Will be marked',
    aiReviewStatDecoded: 'Decoded',
    aiReviewStatFailed: 'Scan failed',
    aiReviewGridTitle: 'Flagged photos — click to clear',
    aiReviewOkBadge: 'OK',
    aiReviewViewFullSize: 'View full size',
    aiReviewEmptyTitle: 'No quality issues found',
    aiReviewEmptyBody: 'Proceed to culling with the full image set.',
    aiReviewRescan: '← Re-scan',
    aiReviewStartCulling: 'Start Culling →',
    aiReviewMarkAndStart: (count) => `Mark ${count} for Deletion & Start Culling →`,
    aiReviewLightboxHint: 'Click outside or press ESC to close',
    aiIssueLabel: {
      closed_eyes: 'Closed eyes',
      over_exposed: 'Overexposed',
      under_exposed: 'Underexposed',
      black_frame: 'Black frame',
      white_frame: 'White frame',
      weird_composition: 'Composition',
      blurred: 'Blurred',
      out_of_focus: 'Out of focus',
      missed_flash: 'Missed flash',
      no_subject: 'No subject',
    },
    aiIssueDescription: {
      closed_eyes: 'One or more detected eyes appear closed or half-open.',
      over_exposed: 'The frame has clipped highlights or appears too bright.',
      under_exposed: 'The frame is too dark or weighted toward blocked shadows.',
      black_frame: 'Almost the entire frame is black.',
      white_frame: 'Almost the entire frame is white.',
      weird_composition: 'The frame has a likely composition or subject placement issue.',
      blurred: 'The frame has very low edge detail and appears blurred.',
      out_of_focus: 'The frame has smeared detail consistent with missed focus.',
      missed_flash: 'The subject appears too dark compared with the environment.',
      no_subject: 'No clear usable subject is visible in the frame.',
    },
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
    noPreview: '无预览',
    supportCta: '请我喝杯咖啡',
    back: '← 返回',
    moveToTrash: (n) => `将 ${n} 个文件移入废纸篓`,
    movingToTrash: '正在移入废纸篓…',
    movedToTrash: (n) => `${n} 个文件已移入废纸篓`,
    partiallyMovedToTrash: (moved, total) => `${moved} / ${total} 个文件已移入废纸篓`,
    failedToMoveToTrash: (failed, total) => `${failed} / ${total} 个文件无法移入废纸篓`,
    deleteFailuresIntro: '部分文件无法移入废纸篓，请解决问题后重试。',
    failedFiles: '失败文件',
    acknowledgeFailures: '确认已查看失败项',
    imagesKept: (n) => `已保留 ${n} 张图片`,
    startOver: '← 重新开始',
    retryDelete: '重试失败项目',
    unknownFileError: '未知文件错误',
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
    aiScanStatus: {
      'downloading-model': '正在下载 AI 模型…',
      'loading-model': '正在加载 AI 模型…',
      scanning: '正在扫描图片质量…',
    },
    aiScanPreparing: '正在准备…',
    aiScanCachedModel: '模型会缓存到本机，后续可离线使用。',
    aiScanRawPreviewSkipped: '扫描时跳过 RAW 预览',
    aiScanBadge: 'AI 扫描',
    aiScanCancel: '取消',
    aiReviewBadge: 'AI',
    aiReviewTitle: 'AI 质量扫描结果',
    aiReviewPartial: '部分完成',
    aiReviewNoIssuesSummary: (total) => `已扫描 ${total} 张照片，未发现质量问题。`,
    aiReviewIssuesSummary: (findings, total) => `已扫描 ${total} 张，发现 ${findings} 张可能存在质量问题。`,
    aiReviewNoFaceNote: (count) => `${count} 张未检测到人脸；仍已执行曝光和清晰度检查。`,
    aiReviewSkippedNote: (count) => `${count} 张无法解码，未能进行 AI 扫描。`,
    aiReviewInstruction: '点击任意照片可清除 AI 标记，避免将误判照片删除。',
    aiReviewScanErrorsTitle: '扫描警告',
    aiReviewScanErrorMessage: (message) => {
      if (message === 'timeout' || message === 'image fetch timeout') return '图片加载超时'
      if (message === 'load failed') return '图片加载失败'
      if (message === '2D canvas unavailable') return '无法创建图片分析画布'
      if (message.startsWith('image fetch failed')) return '无法读取图片'
      if (message.startsWith('Model download failed')) return '模型下载失败'
      if (message.startsWith('Pose model download failed')) return '姿态模型下载失败'
      if (message === 'Face detector is not initialized') return '人脸检测器未初始化'
      if (message === 'Pose detector is not initialized') return '姿态检测器未初始化'
      return message
    },
    aiReviewStatFlagged: 'AI 标记',
    aiReviewStatCleared: '已清除',
    aiReviewStatWillMark: '将标记',
    aiReviewStatDecoded: '已解码',
    aiReviewStatFailed: '扫描失败',
    aiReviewGridTitle: '已标记照片 — 点击可清除',
    aiReviewOkBadge: '通过',
    aiReviewViewFullSize: '查看大图',
    aiReviewEmptyTitle: '未发现质量问题',
    aiReviewEmptyBody: '将使用完整图片集继续筛选。',
    aiReviewRescan: '← 重新扫描',
    aiReviewStartCulling: '开始筛图 →',
    aiReviewMarkAndStart: (count) => `标记 ${count} 张删除并开始筛图 →`,
    aiReviewLightboxHint: '点击外部或按 ESC 关闭',
    aiIssueLabel: {
      closed_eyes: '闭眼',
      over_exposed: '过曝',
      under_exposed: '欠曝',
      black_frame: '全黑画面',
      white_frame: '全白画面',
      weird_composition: '构图',
      blurred: '模糊',
      out_of_focus: '失焦',
      missed_flash: '补光不足',
      no_subject: '无主体',
    },
    aiIssueDescription: {
      closed_eyes: '检测到一只或多只眼睛闭合或半闭。',
      over_exposed: '画面高光溢出或整体过亮。',
      under_exposed: '画面过暗或阴影细节严重丢失。',
      black_frame: '几乎整张画面为黑色。',
      white_frame: '几乎整张画面为白色。',
      weird_composition: '画面可能存在构图或主体位置问题。',
      blurred: '画面边缘细节很少，疑似模糊。',
      out_of_focus: '画面细节发虚，疑似失焦。',
      missed_flash: '主体相对环境明显偏暗，可能补光不足。',
      no_subject: '未识别到清晰可用的主体。',
    },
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
