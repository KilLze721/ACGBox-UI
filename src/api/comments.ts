import { get, post } from './http'

// 评论作者与评论 ID 是 bigint，管理端只按十进制字符串展示，不做数值转换。
export type CommentTargetType = 'ANIME' | 'BOOK'
export type CommentVisibility = 'VISIBLE' | 'HIDDEN'

export interface AdminCommentRow {
  id: string
  authorId: string
  username: string
  nickname: string | null
  avatarUrl: string | null
  content: string
  createdAt: string
  targetType: CommentTargetType
  targetId: number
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
  targetId?: number
  visibility?: CommentVisibility
}

// 管理端评论列表与隐藏操作沿用 /admin 前缀和统一 Result 包装。
export function getCommentsPage(query: AdminCommentQuery, signal?: AbortSignal) {
  return get<AdminCommentPage>('/admin/comments', query, signal)
}

export function hideComment(commentId: string) {
  return post<null>(`/admin/comments/${encodeURIComponent(commentId)}/hide`, {})
}
