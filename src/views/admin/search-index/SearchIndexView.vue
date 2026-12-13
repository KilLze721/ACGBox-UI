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
  <main class="management-cards">
    <header class="management-hero">
      <div class="management-hero-copy">
        <h1>搜索索引</h1>
        <p>重建所有已公开动画与书籍的搜索索引。</p>
      </div>
      <button type="button" class="primary-button" :disabled="!canStart" @click="confirmStart">
        <AdminIcon name="refresh" />{{ submitting ? '正在提交…' : '重建搜索索引' }}
      </button>
    </header>
    <section class="card index-status">
      <h2>重建进度</h2>
      <div v-if="error" role="alert">
        <p>{{ error }}</p>
        <button type="button" class="secondary-button" @click="update()">重新查询状态</button>
      </div>
      <p v-else-if="!task" role="status">正在读取任务状态…</p>
      <template v-if="task">
        <p role="status">
          {{ error ? '上次读取：' : '' }}{{ labels[task.status] }} · {{ task.stage }}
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
            <dt>已处理 / 公开作品总数</dt>
            <dd>{{ task.processed }} / {{ task.total }}</dd>
          </div>
          <div>
            <dt>已写入动画</dt>
            <dd>{{ task.animeCount }}</dd>
          </div>
          <div>
            <dt>已写入书籍</dt>
            <dd>{{ task.bookCount }}</dd>
          </div>
        </dl>
      </template>
    </section>
  </main>
</template>

<style scoped>
/* 统计项随可用宽度换行，进度条沿用管理端强调色。 */
.index-status {
  display: grid;
  gap: 1rem;
  margin-top: 1rem;
  padding: clamp(1rem, 3vw, 2rem);
}
h2,
p,
dl,
dd {
  margin: 0;
}
dl {
  display: flex;
  flex-wrap: wrap;
  gap: 1rem 3rem;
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
