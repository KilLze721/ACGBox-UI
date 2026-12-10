<script setup lang="ts">
/**
 * 管理员与编辑的评论管理页面：按作品类型、作品名称与状态筛选公开评论，
 * 确认后隐藏违规评论。权限最终以服务端校验为准。
 */
import '@/assets/css/adminManagementCards.css'
import { computed, onBeforeUnmount, reactive, ref } from 'vue'
import { getCommentsPage, hideComment } from '@/api/comments'
import type { AdminCommentRow, CommentTargetType, CommentVisibility } from '@/api/comments'
import AdminIcon from '@/components/admin/AdminIcon.vue'
import AdminTableScroll from '@/components/admin/AdminTableScroll.vue'
import ArchiveSelect from '@/components/admin/ArchiveSelect.vue'
import { useModalLayer } from '@/utils/useModalLayer'

const typeValues: CommentTargetType[] = ['ANIME', 'BOOK']
const typeOptions = typeValues.map((value, index) => ({
  id: index + 1,
  name: value === 'ANIME' ? '动画' : '书籍',
}))
const visibilityOptions = [
  { id: 1, name: '可见' },
  { id: 2, name: '已隐藏' },
]

// 默认只查可见评论，与后端默认值保持一致。
const filters = reactive<{
  targetType: CommentTargetType | ''
  targetName: string
  visibility: CommentVisibility
}>({
  targetType: '',
  targetName: '',
  visibility: 'VISIBLE',
})
const applied = ref<{
  targetType?: CommentTargetType
  targetName?: string
  visibility: CommentVisibility
}>({
  visibility: 'VISIBLE',
})
const rows = ref<AdminCommentRow[]>([])
const page = ref(1)
const total = ref(0)
const totalPages = ref(0)
const loading = ref(true)
const loadError = ref('')
const jumpPage = ref('1')
const actionTarget = ref<AdminCommentRow | null>(null)
const hiding = ref(false)
const actionError = ref('')
let controller: AbortController | undefined

const hasFilters = computed(() => Boolean(applied.value.targetType || applied.value.targetName))
const firstResult = computed(() => (total.value ? (page.value - 1) * 20 + 1 : 0))
const lastResult = computed(() => Math.min(page.value * 20, total.value))
const pageNumbers = computed(() => {
  const last = totalPages.value
  const current = page.value
  const first = Math.max(1, Math.min(current - 2, last - 4))
  return Array.from({ length: Math.min(5, Math.max(last, 0)) }, (_, index) => first + index).filter(
    (number) => number >= 1 && number <= last
  )
})
const typeFilterModel = computed({
  get: () => {
    const index = typeValues.indexOf(filters.targetType || 'ANIME')
    return filters.targetType ? String(index + 1) : ''
  },
  set: (value: string) => {
    filters.targetType = value ? typeValues[Number(value) - 1] ?? '' : ''
  },
})
const visibilityModel = computed({
  get: () => (filters.visibility === 'HIDDEN' ? '2' : '1'),
  set: (value: string) => {
    filters.visibility = value === '2' ? 'HIDDEN' : 'VISIBLE'
  },
})
const actionOpen = computed(() => actionTarget.value !== null)
const dialog = useModalLayer(actionOpen, closeAction)

async function load(target = page.value) {
  controller?.abort()
  const request = new AbortController()
  controller = request
  loading.value = true
  loadError.value = ''
  try {
    const result = await getCommentsPage({ page: target, ...applied.value }, request.signal)
    if (request.signal.aborted) return
    rows.value = result.rows
    total.value = result.total
    totalPages.value = result.totalPages
    page.value = result.page
    jumpPage.value = String(result.page)
    // 处理完最后一页的最后一条后回到仍在范围的页码。
    if (result.totalPages > 0 && result.page > result.totalPages) void load(result.totalPages)
  } catch (error) {
    if (!request.signal.aborted)
      loadError.value =
        error instanceof Error && error.message ? error.message : '评论读取失败，请稍后重试。'
  } finally {
    if (controller === request) loading.value = false
  }
}

function applyFilters() {
  const text = filters.targetName.trim()
  applied.value = {
    targetType: filters.targetType || undefined,
    targetName: text || undefined,
    visibility: filters.visibility,
  }
  void load(1)
}

function resetFilters() {
  filters.targetType = ''
  filters.targetName = ''
  filters.visibility = 'VISIBLE'
  applied.value = { visibility: 'VISIBLE' }
  void load(1)
}

function changePage(next: number | string) {
  const value = Number(next)
  if (!Number.isFinite(value)) return
  const target = Math.min(Math.max(1, Math.trunc(value)), Math.max(1, totalPages.value))
  if (target === page.value) {
    jumpPage.value = String(page.value)
    return
  }
  void load(target)
}

// 作品记录被删除时名称为空，列表与确认弹窗统一显示占位文案。
function targetLabel(row: AdminCommentRow) {
  return row.targetName?.trim() || '作品已删除'
}

function timeText(value: string) {
  return value.replace('T', ' ').slice(0, 16)
}

function requestHide(row: AdminCommentRow) {
  actionError.value = ''
  actionTarget.value = row
}

function closeAction() {
  if (hiding.value) return
  actionTarget.value = null
}

async function confirmHide() {
  const target = actionTarget.value
  if (!target || hiding.value) return
  hiding.value = true
  actionError.value = ''
  try {
    await hideComment(target.id)
    actionTarget.value = null
    // 当前页最后一条被隐藏时回到上一页，其余情况刷新当前页。
    if (rows.value.length === 1 && page.value > 1) void load(page.value - 1)
    else void load(page.value)
  } catch (error) {
    actionError.value =
      error instanceof Error && error.message ? error.message : '隐藏评论失败，请稍后重试。'
  } finally {
    hiding.value = false
  }
}

void load(1)

onBeforeUnmount(() => {
  controller?.abort()
})
</script>

<template>
  <section class="comments-management management-cards">
    <section class="page-hero management-hero" aria-labelledby="commentsPageTitle">
      <div class="hero-copy management-hero-copy">
        <p class="eyebrow management-eyebrow">ACGBOX · COMMENT MODERATION</p>
        <h1 id="commentsPageTitle">评论管理 <span>COMMENT MODERATION</span></h1>
        <p>
          处理公开站的违规评论。隐藏后公开详情页不再展示该评论，且无法恢复；仅管理员与编辑可访问。
        </p>
      </div>
    </section>

    <section
      class="list-card management-list-card"
      aria-labelledby="commentsListTitle"
      :aria-busy="loading"
    >
      <header class="list-header management-list-header">
        <div>
          <h2 id="commentsListTitle">评论列表</h2>
          <p>默认只显示可见评论</p>
        </div>
        <div class="header-actions management-list-actions">
          <span class="list-meta management-list-meta">{{
            loading ? '正在读取…' : `共 ${total} 条评论`
          }}</span>
        </div>
      </header>

      <form
        class="filter-row management-filter management-filter-fields"
        @submit.prevent="applyFilters"
        @reset.prevent="resetFilters"
      >
        <div class="field management-filter-field">
          <label for="filterCommentType">作品类型</label>
          <ArchiveSelect
            id="filterCommentType"
            v-model="typeFilterModel"
            class="management-filter-select"
            :options="typeOptions"
            placeholder="全部类型"
            label="作品类型"
          />
        </div>
        <div class="field management-filter-field">
          <label for="filterCommentTarget">作品名称</label>
          <input
            id="filterCommentTarget"
            v-model="filters.targetName"
            type="text"
            placeholder="输入作品名称"
            autocomplete="off"
            aria-label="作品名称"
          />
        </div>
        <div class="field management-filter-field">
          <label for="filterCommentVisibility">状态</label>
          <ArchiveSelect
            id="filterCommentVisibility"
            v-model="visibilityModel"
            class="management-filter-select"
            :options="visibilityOptions"
            placeholder="可见"
            label="评论状态"
            :show-placeholder-option="false"
          />
        </div>
        <div class="management-filter-actions">
          <button type="submit" :disabled="loading"><AdminIcon name="filter" />筛选</button>
          <button type="reset" :disabled="loading"><AdminIcon name="reset" />重置</button>
        </div>
      </form>

      <AdminTableScroll v-if="rows.length">
        <table class="management-table">
          <thead>
            <tr>
              <th scope="col">作品</th>
              <th scope="col">作者</th>
              <th scope="col">内容</th>
              <th scope="col">时间</th>
              <th scope="col">状态</th>
              <th class="management-actions-cell" scope="col">操作</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="row in rows" :key="row.id">
              <td>
                <span class="comment-target">{{
                  row.targetType === 'ANIME' ? '动画' : '书籍'
                }}</span
                >&nbsp;<span class="comment-target-name">{{ targetLabel(row) }}</span>
              </td>
              <td>
                <div class="comment-author">
                  <strong>{{ row.username }}</strong>
                  <span class="comment-author-nickname">{{
                    row.nickname?.trim() || '未设置昵称'
                  }}</span>
                </div>
              </td>
              <td class="comment-content">
                <p>{{ row.content }}</p>
              </td>
              <td class="comment-time">{{ timeText(row.createdAt) }}</td>
              <td>
                <span class="comment-state" :class="{ hidden: row.visibility === 'HIDDEN' }">
                  {{ row.visibility === 'HIDDEN' ? '已隐藏' : '可见' }}
                </span>
              </td>
              <td class="management-actions-cell">
                <button
                  v-if="row.visibility === 'VISIBLE'"
                  class="text-action management-row-action"
                  type="button"
                  :aria-label="`隐藏评论 ${row.id}`"
                  @click="requestHide(row)"
                >
                  <AdminIcon name="view-off" />隐藏
                </button>
                <span v-else class="comment-no-action">已处理</span>
              </td>
            </tr>
          </tbody>
        </table>
      </AdminTableScroll>

      <div
        v-if="loadError || !rows.length"
        class="empty-state management-list-state"
        :class="{ 'is-error': !!loadError }"
        :role="loadError ? 'alert' : 'status'"
      >
        <span class="empty-illustration management-state-icon">
          <AdminIcon :name="loadError ? 'refresh' : loading ? 'clock' : 'search-full'" />
        </span>
        <strong>{{
          loading
            ? '正在读取评论…'
            : loadError
            ? '评论读取失败'
            : hasFilters
            ? '没有找到匹配评论'
            : '暂无可见评论'
        }}</strong>
        <p>
          {{
            loading
              ? '请稍候。'
              : loadError ||
                (hasFilters ? '试试调整作品类型、作品名称或状态。' : '公开站还没有可见评论。')
          }}
        </p>
        <button v-if="loadError" class="secondary-button" type="button" @click="load()">
          重新加载
        </button>
        <button
          v-else-if="!loading && hasFilters"
          class="secondary-button"
          type="button"
          @click="resetFilters"
        >
          清除筛选
        </button>
      </div>

      <footer class="pagination management-pagination" :inert="loading">
        <span class="page-summary"
          >共 {{ total }} 条 · 当前 {{ firstResult }}–{{ lastResult }} 条</span
        >
        <div class="page-controls management-page-controls">
          <button
            type="button"
            aria-label="上一页"
            :disabled="loading || page <= 1"
            @click="changePage(page - 1)"
          >
            <AdminIcon name="left" />
          </button>
          <button
            v-for="number in pageNumbers"
            :key="number"
            type="button"
            :class="{ current: page === number }"
            :aria-label="`第 ${number} 页`"
            :aria-current="page === number ? 'page' : undefined"
            :disabled="loading"
            @click="changePage(number)"
          >
            {{ number }}
          </button>
          <button
            type="button"
            aria-label="下一页"
            :disabled="loading || page >= totalPages"
            @click="changePage(page + 1)"
          >
            <AdminIcon name="right" />
          </button>
          <label class="page-note" for="commentsJumpPage">跳至</label>
          <input
            id="commentsJumpPage"
            v-model="jumpPage"
            class="jump-page"
            type="number"
            min="1"
            :max="totalPages || 1"
            :disabled="loading || !totalPages"
            aria-label="跳转页码"
            @change="changePage(jumpPage)"
            @keydown.enter.prevent="changePage(jumpPage)"
          />
          <span class="page-note">页</span>
        </div>
      </footer>
    </section>

    <Teleport to="body">
      <div
        v-if="actionTarget"
        ref="dialog"
        class="comments-action-layer"
        role="dialog"
        aria-modal="true"
        aria-labelledby="commentActionTitle"
        tabindex="-1"
        @click.self="closeAction"
        @keydown.esc.stop.prevent="closeAction"
      >
        <section class="dialog">
          <span class="dialog-icon"><AdminIcon name="view-off" /></span>
          <h2 id="commentActionTitle">确认隐藏这条评论？</h2>
          <p>隐藏后公开详情页不再展示该评论，作者无法自行恢复。请确认内容确属违规。</p>
          <div class="comment-preview">
            <strong
              >{{ actionTarget.username }} ·
              {{ actionTarget.targetType === 'ANIME' ? '动画' : '书籍' }}
              {{ targetLabel(actionTarget) }}</strong
            >
            <p>{{ actionTarget.content }}</p>
          </div>
          <p v-if="actionError" class="dialog-alert show" role="alert">{{ actionError }}</p>
          <div class="dialog-actions">
            <button class="secondary-button" type="button" :disabled="hiding" @click="closeAction">
              取消
            </button>
            <button class="danger-button" type="button" :disabled="hiding" @click="confirmHide">
              {{ hiding ? '正在隐藏…' : '确认隐藏' }}
            </button>
          </div>
        </section>
      </div>
    </Teleport>
  </section>
</template>

<style scoped>
/* 三个筛选项与操作按钮同排，窄屏时逐项换行。 */
.filter-row {
  display: grid;
  grid-template-columns: minmax(150px, 1fr) minmax(170px, 1fr) minmax(130px, 0.8fr) auto;
  align-items: end;
  gap: 10px;
  padding: 14px 17px;
  border-bottom: 1px solid var(--line);
}

.comments-action-layer {
  position: fixed;
  inset: 0;
  z-index: 1400;
  display: grid;
  padding: 20px;
  background: rgba(20, 19, 33, 0.48);
  overscroll-behavior: contain;
  place-items: center;
}

.comment-target {
  display: inline-flex;
  align-items: center;
  padding: 3px 7px;
  color: var(--accent);
  background: var(--accent-soft);
  border-radius: 6px;
  font-size: 10px;
  font-weight: 600;
}

.comment-target-name {
  color: var(--ink-soft);
  font-size: 12px;
  overflow-wrap: anywhere;
}

.comment-author strong {
  display: block;
  font-family: var(--font-display);
  font-size: 12px;
}

.comment-author-nickname {
  display: block;
  margin-top: 2px;
  color: var(--ink-faint);
  font-size: 10px;
  overflow-wrap: anywhere;
}

.comment-content {
  min-width: 240px;
  max-width: 460px;
}

.comment-content p {
  margin: 0;
  color: var(--ink-soft);
  font-size: 11px;
  line-height: 1.55;
  white-space: pre-line;
  overflow-wrap: anywhere;
}

.comment-time {
  color: var(--ink-soft);
  font-size: 10px;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.comment-state {
  display: inline-flex;
  padding: 4px 8px;
  color: var(--success);
  background: var(--success-soft);
  border-radius: 6px;
  font-size: 10px;
  font-weight: 600;
}

.comment-state.hidden {
  color: var(--ink-faint);
  background: var(--surface-muted);
}

.comment-no-action {
  color: var(--ink-faint);
  font-size: 10px;
}

.comment-preview {
  max-height: 180px;
  padding: 12px;
  margin-top: 16px;
  overflow-y: auto;
  background: var(--surface-muted);
  border: 1px solid var(--line);
  border-radius: 12px;
}

.comment-preview strong {
  display: block;
  font-family: var(--font-display);
  font-size: 11px;
}

.comment-preview p {
  margin-top: 6px;
  color: var(--ink-soft);
  font-size: 11px;
  line-height: 1.6;
  white-space: pre-line;
  overflow-wrap: anywhere;
}

@media (max-width: 720px) {
  .filter-row {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
