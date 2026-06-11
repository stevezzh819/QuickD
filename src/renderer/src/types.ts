export type ActionType = 'keep' | 'delete'

export interface Action {
  type: ActionType
  index: number
  path: string
}

export type AppScreen = 'welcome' | 'ai-prompt' | 'ai-scanning' | 'ai-review' | 'culling' | 'summary' | 'ai-debug'

export type EnterFrom = 'scale' | 'undo-left' | 'undo-right' | 'nav-left' | 'nav-right'
