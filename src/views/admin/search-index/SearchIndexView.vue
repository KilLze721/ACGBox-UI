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
import { getRebuildStatus, rebuildSearchIndex, type SearchIndexTask } from '@/api/searchIndex'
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

function confirmStart() {
  if (canStart.value && window.confirm('确认重建全部已公开动画与书籍的搜索索引？'))
    void update(true)
}

// 工作台缓存页面，返回标签时重新读取服务端状态，并丢弃上次离页后的响应。
function enter() {
  if (active) return
  active = true
  task.value = undefined
  void update()
}
function leave() {
  active = false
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
      <button type="button" class="primary-button" :disabled="!canStart" @click="confirmStart">
        <AdminIcon name="refresh" />{{ submitting ? '正在提交…' : '重建搜索索引' }}
      </button>
    </header>
    <section class="card index-status">
      <div class="status-heading">
        <h2>重建进度</h2>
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
            <dt><AdminIcon name="search-full" />已处理 / 公开作品总数</dt>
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
  </main>
</template>

<style scoped>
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
