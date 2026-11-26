export const APP_NAME = 'Ultimate Werewolf'
export const APP_NAME_ZH = '終極狼人殺'

const envRepo = (import.meta.env.VITE_REPO_URL ?? '').trim()
export const REPO_URL = envRepo || 'https://github.com/YOUR-NAME/ultimate-werewolf'

export const PLAYABLE_ROLE_COUNT = 19
