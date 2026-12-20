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

/** 分别读取正式索引和数据库的当前数量，索引不可读时保留空值。 */
export function getSearchIndexStats(signal: AbortSignal) {
  return get<{ indexedCount: number | null; publicCount: number }>('/search-index/stats', {}, signal)
}

export function rebuildSearchIndex(signal: AbortSignal) {
  return post<SearchIndexTask>('/search-index/rebuild', undefined, signal)
}
