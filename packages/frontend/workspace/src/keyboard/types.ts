export type SendShortcut = 'enter' | 'mod-enter'

export interface KeyEventLike {
  key: string
  keyCode?: number
  which?: number
  isComposing?: boolean
  shiftKey?: boolean
  metaKey?: boolean
  ctrlKey?: boolean
  altKey?: boolean
  nativeEvent?: { isComposing?: boolean; keyCode?: number }
}
