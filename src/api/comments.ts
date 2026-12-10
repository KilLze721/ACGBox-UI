import { get, post } from './http'

// 评论 ID 是 bigint，管理端只按十进制字符串展示；行内返回作品名称与作者用户名、昵称。
export type CommentTargetType = 'ANIME' | 'BOOK'
export type CommentVisibility = 'VISIBLE' | 'HIDDEN'

export interface AdminCommentRow {
  id: string
  username: string
  nickname: string | null
  avatarUrl: string | null
  content: string
  createdAt: string
  targetType: CommentTargetType
  // 作品记录被删除时后端 LEFT JOIN 结果为 null，列表显示占位文案。
  targetName: string | null
  visibility: CommentVisibility
}

export interface AdminCommentPage {
  rows: AdminCommentRow[]
  total: number
  page: number
  pageSize: number
  totalPages: number
}

export interface AdminCommentQuery {
  page: number
  targetType?: CommentTargetType
  // 作品名称按去除两端空白后的包含匹配，由后端负责大小写不敏感比较。
  targetName?: string
  visibility?: CommentVisibility
}

// 管理端评论列表与隐藏操作沿用 /admin 前缀和统一 Result 包装。
export function getCommentsPage(query: AdminCommentQuery, signal?: AbortSignal) {
  return get<AdminCommentPage>('/admin/comments', query, signal)
}

export function hideComment(commentId: string) {
  return post<null>(`/admin/comments/${encodeURIComponent(commentId)}/hide`, {})
}
