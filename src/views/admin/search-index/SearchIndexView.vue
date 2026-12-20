<script setup lang="ts">
import {
  computed,
  onActivated,
  onDeactivated,
  onMounted,
  onBeforeUnmount,
  ref,
  shallowRef,
} from 'vue'
import AdminIcon from '@/components/admin/AdminIcon.vue'
import { useModalLayer } from '@/utils/useModalLayer'
import { getRebuildStatus, getSearchIndexStats, rebuildSearchIndex, type SearchIndexTask } from '@/api/searchIndex'
import '@/assets/css/adminManagementCards.css'

const labels = { IDLE: '尚未开始', RUNNING: '处理中', SUCCEEDED: '重建成功', FAILED: '重建失败' }
const task = ref<SearchIndexTask>()
const error = ref('')
const submitting = ref(false)
const request = shallowRef<AbortController>()
const canStart = computed(
  () => task.value && task.value.status !== 'RUNNING' && !error.value && !request.value,
)
let timer: ReturnType<typeof setTimeout> | undefined
let active = false

const stats = ref<Awaited<ReturnType<typeof getSearchIndexStats>>>()
const statsRequest = shallowRef<AbortController>()
// 刷新时清空旧值，重建结束后的新读取优先于尚未返回的统计请求。
async function refreshStats() {
  statsRequest.value?.abort()
  const controller = new AbortController()
  statsRequest.value = controller
  stats.value = undefined
  try {
    const current = await getSearchIndexStats(controller.signal)
    if (!controller.signal.aborted) stats.value = current
  } catch {
    // 统计不可用时仍可单独查询或启动重建。
  } finally {
    if (statsRequest.value === controller) statsRequest.value = undefined
  }
}

// 每次读取结束后才安排下一次查询，提交结果不确定时也只允许先查询。
async function update(start = false) {
  if (!active || request.value) return
  const controller = new AbortController()
  request.value = controller
  submitting.value = start
  error.value = ''
  try {
    const result = await (start ? rebuildSearchIndex : getRebuildStatus)(controller.signal)
    if (controller.signal.aborted) return
    if (!result || !Object.keys(labels).includes(result.status))
      throw new Error('服务返回了未知任务状态')
    if ((start || task.value?.status === 'RUNNING') && ['SUCCEEDED', 'FAILED'].includes(result.status)) void refreshStats()
    task.value = result
    if (result.status === 'RUNNING') timer = setTimeout(() => void update(), 2000)
  } catch (cause) {
    if (!controller.signal.aborted) {
      const detail = cause instanceof Error ? cause.message : '请稍后重试'
      error.value = (start ? '发起重建失败，请核对任务状态。' : '无法读取重建进度。') + detail
    }
  } finally {
    if (request.value === controller) {
      request.value = undefined
      submitting.value = false
    }
  }
}

// 确认层复用管理端的焦点管理与滚动锁，仅明确确认后发起重建。
const confirming = ref(false)
function dismiss() {
  confirming.value = false
}
const dialog = useModalLayer(confirming, dismiss)
function confirmStart() {
  if (!confirming.value || !canStart.value) return
  dismiss()
  void update(true)
}

// 工作台缓存页面，返回标签时重新读取服务端状态，并丢弃上次离页后的响应。
function enter() {
  if (active) return
  active = true
  task.value = undefined
  void update()
  void refreshStats()
}
function leave() {
  dismiss()
  active = false
  statsRequest.value?.abort()
  clearTimeout(timer)
  request.value?.abort()
  request.value = undefined
}
onMounted(enter)
onActivated(enter)
onDeactivated(leave)
onBeforeUnmount(leave)
</script>

<template>
  <main class="management-cards index-page">
    <header class="management-hero">
      <div class="management-hero-copy">
        <h1>搜索索引</h1>
        <p>索引范围包含所有已公开的动画与书籍。</p>
      </div>
      <button
        type="button"
        class="primary-button"
        aria-haspopup="dialog"
        :disabled="!canStart"
        @click="confirming = true"
      >
        <AdminIcon name="refresh" />{{ submitting ? '正在提交…' : '重建搜索索引' }}
      </button>
    </header>
    <section class="card index-status current-stats">
      <div class="status-heading">
        <h2>当前作品数量</h2>
        <button class="secondary-button" type="button" :disabled="!!statsRequest" @click="refreshStats">
          <AdminIcon name="refresh" />刷新数量
        </button>
      </div>
      <dl aria-live="polite">
        <div><dt>当前索引作品数</dt><dd>{{ stats?.indexedCount ?? (statsRequest ? '读取中…' : '暂不可用') }}</dd></div>
        <div><dt>当前公开作品数</dt><dd>{{ stats?.publicCount ?? (statsRequest ? '读取中…' : '暂不可用') }}</dd></div>
      </dl>
      <small>作品变更后，索引数量会在增量同步完成后更新。</small>
    </section>
    <section class="card index-status">
      <div class="status-heading">
        <h2>{{ task?.status === 'RUNNING' ? '本次重建进度' : task?.taskId ? '上次重建结果' : '重建进度' }}</h2>
        <span v-if="task" class="status-label" :data-state="task.status" role="status">
          {{ error ? '上次读取：' : '' }}{{ labels[task.status] }}
        </span>
      </div>
      <div v-if="error" role="alert">
        <p>{{ error }}</p>
        <button type="button" class="secondary-button" @click="update()">重新查询状态</button>
      </div>
      <p v-else-if="!task" role="status">正在读取任务状态…</p>
      <template v-if="task">
        <p v-if="task.stage && task.stage !== labels[task.status]" role="status">
          {{ task.stage }}
        </p>
        <p v-if="task.status === 'FAILED' && task.errorMessage" role="alert">
          {{ task.errorMessage }}
        </p>
        <progress
          v-if="task.status === 'RUNNING'"
          aria-label="作品处理进度"
          :value="task.total ? task.processed : undefined"
          :max="task.total || 1"
        />
        <dl>
          <div>
            <dt><AdminIcon name="search-full" />已处理 / 任务总数</dt>
            <dd>{{ task.processed }} / {{ task.total }}</dd>
          </div>
          <div>
            <dt><AdminIcon name="anime" />已写入动画</dt>
            <dd>{{ task.animeCount }}</dd>
          </div>
          <div>
            <dt><AdminIcon name="book" />已写入书籍</dt>
            <dd>{{ task.bookCount }}</dd>
          </div>
        </dl>
      </template>
    </section>
    <Teleport to="body">
      <div v-if="confirming" class="index-confirm-layer" @pointerdown.self="dismiss">
        <section
          ref="dialog"
          class="index-confirm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="index-confirm-title"
          aria-describedby="index-confirm-description"
          tabindex="-1"
        >
          <span class="index-confirm-icon"><AdminIcon name="refresh" /></span>
          <h2 id="index-confirm-title">重建搜索索引？</h2>
          <p id="index-confirm-description">
            将重新索引全部已公开的动画和书籍。任务在后台运行，可随时返回此页查看进度。
          </p>
          <footer>
            <button type="button" class="secondary-button" @click="dismiss">取消</button>
            <button type="button" class="primary-button" @click="confirmStart">确认重建</button>
          </footer>
        </section>
      </div>
    </Teleport>
  </main>
</template>

<style scoped>
/* 当前数量独立分栏，小屏仍保留两个可对照的数值。 */
.current-stats { margin-bottom: 1rem; }
.current-stats dl { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); }
.current-stats dl > div { grid-column: auto; }
.current-stats small { color: var(--ink-soft); }
.current-stats button svg { width: 1em; height: 1em; fill: none; stroke: currentColor; stroke-width: 1.6; }
/* 居中的确认卡片采用工作台主题色，窄屏保留屏幕边距和可滚动内容。 */
.index-confirm-layer {
  position: fixed;
  inset: 0;
  z-index: 1400;
  display: grid;
  place-items: center;
  padding: 16px;
  background: rgb(20 19 33 / 48%);
}
.index-confirm {
  width: min(100%, 420px);
  max-height: 90dvh;
  overflow: auto;
  padding: 24px;
  border: 1px solid var(--line);
  border-radius: 20px;
  background: var(--surface-solid);
  color: var(--ink);
  box-shadow: 0 16px 64px rgb(20 19 33 / 20%);
}
.index-confirm-icon {
  display: inline-grid;
  place-items: center;
  width: 42px;
  height: 42px;
  border-radius: 13px;
  background: var(--violet-soft);
  color: var(--violet);
}
.index-confirm-icon svg {
  width: 22px;
  height: 22px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.7;
}
.index-confirm h2 {
  margin: 16px 0 8px;
  font-size: 1.35rem;
}
.index-confirm p {
  color: var(--ink-soft);
  font-size: 0.9rem;
  line-height: 1.75;
}
.index-confirm footer {
  display: flex;
  justify-content: flex-end;
  gap: 10px;
  margin-top: 20px;
  padding-top: 16px;
  border-top: 1px solid var(--line);
}
.index-confirm button {
  min-height: 40px;
  padding: 0 18px;
  border: 1px solid var(--line);
  border-radius: 10px;
  color: var(--ink);
  background: var(--surface-muted);
  cursor: pointer;
}
.index-confirm .primary-button {
  background: var(--accent);
  color: white;
}
.index-confirm button:focus-visible {
  outline: 2px solid var(--violet);
  outline-offset: 3px;
}
/* 限制单任务页面的阅读宽度，把状态、错误原因与统计分成三个层次。 */
.index-page {
  max-width: 1040px;
}
.index-page .management-hero {
  min-height: 0;
  padding: 12px 0 24px;
  flex-wrap: wrap;
  background: transparent;
  box-shadow: none;
  border: 0;
  border-radius: 0;
}
.index-page .management-hero::before,
.index-page .management-hero::after {
  display: none;
}
.status-heading,
.status-label,
dt {
  display: flex;
  align-items: center;
  gap: 0.5rem;
}
.status-heading {
  justify-content: space-between;
  flex-wrap: wrap;
}
h2 {
  font-size: 1.25rem;
}
.status-label {
  padding: 0.35rem 0.75rem;
  border-radius: 2rem;
  background: var(--surface-muted);
  font-size: 0.82rem;
}
.status-label::before {
  content: '';
  width: 0.45rem;
  height: 0.45rem;
  border-radius: 50%;
  background: currentColor;
}
.status-label[data-state='FAILED'] {
  color: var(--danger);
  background: var(--danger-soft);
}
.status-label[data-state='SUCCEEDED'] {
  color: var(--success);
  background: var(--success-soft);
}
.status-label[data-state='RUNNING'] {
  color: var(--violet);
  background: var(--violet-soft);
}
[role='alert'] {
  background: var(--surface-muted);
  border-inline-start: 3px solid var(--danger);
  padding: 0.8rem 1rem;
  border-radius: 5px;
  overflow-wrap: anywhere;
}
.index-status {
  display: grid;
  gap: 1rem;
  margin-top: 0;
  padding: clamp(1rem, 3vw, 2rem);
}
h2,
p,
dl,
dd {
  margin: 0;
}
dl {
  display: grid;
  grid-template-columns: 1.3fr 1fr 1fr;
  border-top: 1px solid var(--line);
  padding-top: 1rem;
}
dl > div + div {
  padding-inline-start: clamp(1rem, 3vw, 2.5rem);
  border-inline-start: 1px solid var(--line);
}
dt svg {
  width: 1rem;
  height: 1rem;
  fill: none;
  stroke: var(--violet);
  stroke-width: 1.6;
}
@media (max-width: 640px) {
  dl {
    grid-template-columns: 1fr 1fr;
    row-gap: 1rem;
  }
  dl > div:first-child {
    grid-column: 1 / -1;
  }
  dl > div:nth-child(2) {
    border: 0;
    padding: 0;
  }
}
dt {
  color: var(--ink-soft);
  font-size: 0.875rem;
}
dd {
  margin-top: 0.25rem;
  font-size: 1.4rem;
  font-variant-numeric: tabular-nums;
}
progress {
  width: 100%;
  accent-color: var(--accent);
}
[role='alert'] button {
  margin-top: 0.65rem;
}
</style>
