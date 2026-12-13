import { get, post } from './http'

/** 进度与写入数量均以服务端最近一次任务快照为准。 */
export interface SearchIndexTask {
  taskId: string | null
  status: 'IDLE' | 'RUNNING' | 'SUCCEEDED' | 'FAILED'
  stage: string
  total: number
  processed: number
  animeCount: number
  bookCount: number
  errorMessage: string | null
}

export function getRebuildStatus(signal: AbortSignal) {
  return get<SearchIndexTask>('/search-index/rebuild/status', {}, signal)
}

export function rebuildSearchIndex(signal: AbortSignal) {
  return post<SearchIndexTask>('/search-index/rebuild', undefined, signal)
}
