import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, expect, it, vi } from 'vitest'
import App from '@/App.vue'
import router from '@/router'
import SearchIndexView from '@/views/admin/search-index/SearchIndexView.vue'

// 用隔离响应模拟后端，计时只推进页面的轮询，不启动真实索引重建。
function snapshot(status: string, stage: string, total = 0) {
  return {
    taskId: status === 'IDLE' ? null : 'test',
    status,
    stage,
    total,
    processed: total,
    animeCount: total,
    bookCount: 0,
    errorMessage: status === 'FAILED' ? '切换失败' : null,
  }
}
function response(data: unknown) {
  return new Response(JSON.stringify({ code: 200, data }))
}
// 任务轮询与实时统计分别响应，避免两类请求共享顺序队列。
function stubRequests(taskFetch: (url: string, init: RequestInit) => unknown, statsFetch = vi.fn(async () => response({ indexedCount: 0, publicCount: 0 }))) {
  vi.stubGlobal('fetch', (url: string, init: RequestInit) =>
    url.endsWith('/stats') ? statsFetch() : taskFetch(url, init))
}
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

it.each(['ADMIN', 'EDITOR'])('%s 可从内容管理进入搜索索引', async (role) => {
  localStorage.setItem('acgbox-token', 'test')
  localStorage.setItem('acgbox-user', JSON.stringify({ id: 1, username: 'test', role }))
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => response(snapshot('IDLE', '等待启动'))),
  )
  await router.push('/admin/search-index')
  const page = mount(App, { global: { plugins: [router] } })
  try {
    await vi.dynamicImportSettled()
    await flushPromises()
    expect(page.get('a.nav-item[href="/admin/search-index"]').text()).toContain('搜索索引')
    expect(page.get('h1').text()).toBe('搜索索引')
    expect(page.text()).toContain('等待启动')
  } finally {
    page.unmount()
  }
})

it('确认启动后等待切换，计数达到总数仍轮询，成功后停止', async () => {
  vi.useFakeTimers()
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(response(snapshot('IDLE', '等待启动')))
    .mockResolvedValueOnce(response(snapshot('RUNNING', '统计作品')))
    .mockResolvedValueOnce(response(snapshot('RUNNING', '正在切换', 3)))
    .mockResolvedValueOnce(response(snapshot('SUCCEEDED', '切换完成', 4)))
  stubRequests(fetch)
  const page = mount(SearchIndexView, { global: { stubs: { teleport: true } } })
  await flushPromises()
  const button = page.get('button')
  await button.trigger('click')
  expect(page.get('[role="dialog"]').text()).toContain('全部已公开的动画和书籍')
  await page.get('[role="dialog"] .secondary-button').trigger('click')
  expect(page.find('[role="dialog"]').exists()).toBe(false)
  expect(fetch).toHaveBeenCalledTimes(1)
  await button.trigger('click')
  await page.get('[role="dialog"] .primary-button').trigger('click')
  await button.trigger('click')
  await flushPromises()
  expect(fetch).toHaveBeenCalledTimes(2)
  expect(button.element.disabled).toBe(true)
  expect(page.text()).toContain('0 / 0')
  await vi.advanceTimersByTimeAsync(2000)
  expect(page.text()).toContain('正在切换')
  expect(button.element.disabled).toBe(true)
  await vi.advanceTimersByTimeAsync(4000)
  expect(page.text()).toContain('重建成功')
  expect(page.text()).toContain('4 / 4')
  expect(button.element.disabled).toBe(false)
  expect(fetch).toHaveBeenCalledTimes(4)
  page.unmount()
})

it('重新进入恢复运行进度，查询或发起中断后手动核对，失败任务允许再次发起', async () => {
  vi.useFakeTimers()
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(response(snapshot('RUNNING', '导入中')))
    .mockResolvedValueOnce(response(snapshot('RUNNING', '导入中')))
    .mockRejectedValueOnce(new Error('连接中断'))
    .mockResolvedValueOnce(response(snapshot('FAILED', '任务结束')))
    .mockRejectedValueOnce(new Error('连接中断'))
    .mockResolvedValueOnce(response(snapshot('RUNNING', '导入中')))
  stubRequests(fetch)
  const first = mount(SearchIndexView)
  await flushPromises()
  first.unmount()
  await vi.advanceTimersByTimeAsync(3000)
  expect(fetch).toHaveBeenCalledTimes(1)
  const page = mount(SearchIndexView, { global: { stubs: { teleport: true } } })
  await flushPromises()
  expect(page.text()).toContain('导入中')
  await vi.advanceTimersByTimeAsync(2000)
  expect(page.get('[role="alert"]').text()).toContain('无法读取重建进度')
  await page.get('[role="alert"] button').trigger('click')
  await flushPromises()
  expect(page.text()).toContain('切换失败')
  await page.get('header button').trigger('click')
  await page.get('[role="dialog"] .primary-button').trigger('click')
  await flushPromises()
  expect(page.get('[role="alert"]').text()).toContain('发起重建失败')
  await page.get('[role="alert"] button').trigger('click')
  await flushPromises()
  expect(page.text()).toContain('处理中')
  expect(fetch.mock.calls.filter(([, init]) => init.method === 'POST')).toHaveLength(1)
  page.unmount()
})

it('刷新后显示删除同步后的当前数量，保留历史重建统计', async () => {
  const counts = vi.fn().mockResolvedValueOnce(response({ indexedCount: 1, publicCount: 1 }))
    .mockResolvedValueOnce(response({ indexedCount: 0, publicCount: 0 }))
    .mockResolvedValueOnce(response({ indexedCount: null, publicCount: 0 }))
    .mockRejectedValueOnce(new Error('无法连接'))
  stubRequests(vi.fn(async () => response(snapshot('SUCCEEDED', '完成', 1))), counts)
  const page = mount(SearchIndexView)
  await flushPromises()
  const area = page.get('.current-stats')
  expect(area.findAll('dd').map(item => item.text())).toEqual(['1', '1'])
  for (const expected of [['0', '0'], ['暂不可用', '0'], ['暂不可用', '暂不可用']]) {
    await area.get('button').trigger('click')
    await flushPromises()
    expect(area.findAll('dd').map(item => item.text())).toEqual(expected)
    expect(page.text()).toContain('1 / 1')
  }
  page.unmount()
})
