import { afterEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import App from '@/App.vue'
import router from '@/router'

afterEach(() => vi.unstubAllGlobals())

async function openAnimeList(wrapper: VueWrapper) {
  await wrapper.get('a.nav-item[href="/admin/anime"]').trigger('click')
  // 首次进入列表会懒加载路由组件，等待导入和页面更新完成后再检查可见内容。
  await vi.dynamicImportSettled()
  await flushPromises()
  await vi.waitFor(() =>
    expect(wrapper.find('input[placeholder="输入动画名称、别名或系列"]').exists()).toBe(true),
  )
  await flushPromises()
}

const animeRow = {
  id: 15,
  name: '测试动画',
  aliasNames: [],
  tags: [],
  episodeCount: 12,
  broadcastType: { id: 1, name: 'TV' },
  adaptationType: { id: 1, name: '原创' },
  airDate: '2026-09-26',
  coverImageUrl: null,
  status: 1,
  region: { id: 1, name: '日本' },
  companies: [],
  externalLinks: [],
  personalRating: null,
  series: null,
}

function stubCatalogRequests(
  withAnime = false,
  withSeries = false,
  withCompany = false,
  failSeriesWorks = false,
) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string | URL | Request) => {
      const url = new URL(String(input), 'http://localhost')
      const path = url.pathname
      let data: unknown = []
      if (path.endsWith('/anime/page')) {
        const seriesRow = withSeries
          ? { ...animeRow, series: { id: 7, name: '测试动画系列', description: null } }
          : animeRow
        const baseRow = withCompany
          ? {
              ...seriesRow,
              companies: [{ companyId: 5, companyName: '测试公司', role: '动画制作' }],
            }
          : seriesRow
        const keyword = url.searchParams.get('keyword')
        const row = withSeries && keyword === '测试系列续作'
          ? { ...baseRow, id: 16, name: '测试系列续作' }
          : baseRow
        const matches =
          withAnime &&
          (!keyword || row.name.includes(keyword) || row.series?.name.includes(keyword))
        data = {
          pageNum: 1,
          pageSize: 10,
          total: matches ? 1 : 0,
          pages: matches ? 1 : 0,
          rows: matches ? [row] : [],
        }
      } else if (withCompany && path.endsWith('/companies/5')) {
        data = { id: 5, name: '测试公司', description: '公司简介' }
      } else if (withCompany && path.endsWith('/companies/page')) {
        const matches =
          !url.searchParams.get('name') || '测试公司'.includes(url.searchParams.get('name')!)
        data = {
          pageNum: 1,
          pageSize: Number(url.searchParams.get('pageSize')),
          total: matches ? 1 : 0,
          pages: matches ? 1 : 0,
          rows: matches ? [{ id: 5, name: '测试公司', description: '公司简介' }] : [],
        }
      } else if (withSeries && path.endsWith('/series/7/works')) {
        if (failSeriesWorks) {
          return {
            ok: true,
            status: 200,
            json: async () => ({ code: 500, message: '系列作品暂时无法读取' }),
          }
        }
        const pageNum = Number(url.searchParams.get('pageNum'))
        const pageSize = Number(url.searchParams.get('pageSize'))
        data = {
          series: { id: 7, name: '测试动画系列', description: '测试系列说明' },
          works: {
            pageNum,
            pageSize,
            total: pageSize + 1,
            pages: 2,
            // 动画和书籍使用相同数字 ID，当前作品与跳转都必须按类型区分。
            rows:
              pageNum === 1
                ? [
                    {
                      workType: 'BOOK',
                      workId: 15,
                      name: '测试系列原作',
                      coverImageUrl: null,
                      releaseDate: '2025-05-01',
                      bookTypeName: '轻小说',
                    },
                    {
                      workType: 'ANIME',
                      workId: 15,
                      name: '测试动画',
                      coverImageUrl: null,
                      releaseDate: animeRow.airDate,
                      bookTypeName: null,
                    },
                  ]
                : [
                    {
                      workType: 'ANIME',
                      workId: 16,
                      name: '测试系列续作',
                      coverImageUrl: null,
                      releaseDate: null,
                      bookTypeName: null,
                    },
                  ],
          },
        }
      } else if (withSeries && path.endsWith('/series/7')) {
        data = { id: 7, name: '测试动画系列', description: '测试系列说明' }
      } else if (withSeries && path.endsWith('/series/page')) {
        const name = url.searchParams.get('name')
        const matches = !name || '测试动画系列'.includes(name)
        const pageNum = Number(url.searchParams.get('pageNum'))
        // 模拟按名称搜索后前一页存在同名档案，目标位于第二页。
        const id = name && pageNum === 1 ? 6 : 7
        data = {
          pageNum,
          pageSize: Number(url.searchParams.get('pageSize')),
          total: matches ? (name ? 2 : 1) : 0,
          pages: matches ? (name ? 2 : 1) : 0,
          rows: matches ? [{ id, name: '测试动画系列', description: '测试系列说明' }] : [],
        }
      } else if (withSeries && path.endsWith('/book/page')) {
        const name = '测试系列原作'
        const keyword = url.searchParams.get('keyword')
        const matches = !keyword || name.includes(keyword)
        data = {
          pageNum: 1,
          pageSize: Number(url.searchParams.get('pageSize')),
          total: matches ? 1 : 0,
          pages: matches ? 1 : 0,
          rows: matches
            ? [{
                ...animeRow,
                name,
                bookType: { id: 1, name: '轻小说' },
                publishDate: '2025-05-01',
                volumeCount: null,
                chapterCount: null,
                persons: [],
              }]
            : [],
        }
      } else if (path.endsWith('/page')) {
        data = { pageNum: 1, pageSize: 10, total: 0, pages: 0, rows: [] }
      } else if (path.endsWith('/anime/15') || (withSeries && path.endsWith('/anime/16'))) {
        const isSequel = path.endsWith('/anime/16')
        data = {
          id: isSequel ? 16 : animeRow.id,
          isPublic: false,
          name: isSequel ? '测试系列续作' : animeRow.name,
          episodeCount: animeRow.episodeCount,
          broadcastTypeId: 1,
          adaptationTypeId: 1,
          regionId: 1,
          airDate: animeRow.airDate,
          coverImageUrl: null,
          status: 1,
          description: null,
          aliasNames: [],
          companies: withCompany ? [{ companyId: 5, role: '动画制作' }] : [],
          externalLinks: [],
          tagIds: [],
          persons: [],
          seriesId: withSeries ? 7 : null,
          personalRatingScore: null,
        }
      } else if (withSeries && path.endsWith('/book/15')) {
        data = {
          id: 15,
          name: '测试系列原作',
          isPublic: false,
          bookTypeId: 1,
          adaptationTypeId: 1,
          regionId: 1,
          publishDate: '2025-05-01',
          volumeCount: null,
          chapterCount: null,
          coverImageUrl: null,
          status: 1,
          description: null,
          aliasNames: [],
          companies: [],
          externalLinks: [],
          tagIds: [],
          persons: [],
          seriesId: 7,
          personalRatingScore: null,
        }
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({ code: 200, message: '操作成功', data }),
      }
    }),
  )
}

function seriesWorksQueries() {
  return vi.mocked(fetch).mock.calls
    .map(([input]) => new URL(String(input), 'http://localhost'))
    .filter((url) => /^\/api\/series\/[^/]+\/works$/.test(url.pathname))
}

describe('工作台页面标签', () => {
  it.each([
    ['系列', 'series'],
    ['公司', 'companies'],
    ['人物', 'persons'],
  ])('%s详情在取消或删除失败后保留，删除成功后关闭', async (label, path) => {
    const target = { id: 17, name: `待删除${label}`, description: null }
    const other = { id: 21, name: `保留${label}`, description: null }
    let archives = [target, other]
    const deleteRequests: number[][] = []
    let rejectDelete = true
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: string, options?: RequestInit) => {
        const url = new URL(input, 'http://localhost')
        let data: unknown = []
        if (url.pathname.endsWith('/page')) {
          const rows = url.pathname === `/api/${path}/page` ? archives : []
          data = { rows, total: rows.length, pageNum: 1, pageSize: 20, pages: 1 }
        } else if (url.pathname === `/api/${path}/${target.id}`) {
          data = target
        } else if (url.pathname === `/api/${path}/delete`) {
          const ids: number[] = JSON.parse(String(options?.body))
          deleteRequests.push(ids)
          if (rejectDelete) {
            return {
              ok: true,
              status: 200,
              json: async () => ({ code: 409, message: '该档案仍被作品引用' }),
            }
          }
          archives = archives.filter(({ id }) => !ids.includes(id))
          data = null
        }
        return { ok: true, status: 200, json: async () => ({ code: 200, data }) }
      }),
    )
    sessionStorage.setItem('acgbox-user', JSON.stringify({ id: 1, username: 'admin', role: 'ADMIN' }))
    await router.push(`/admin/${path}`)
    const wrapper = mount(App, { attachTo: document.body, global: { plugins: [router] } })
    await vi.dynamicImportSettled()
    await flushPromises()
    await wrapper
      .findAll('button.management-row-name')
      .find((button) => button.text() === target.name)!
      .trigger('click')
    await flushPromises()

    // 从详情操作区进入确认弹窗，确认范围仅包含当前打开的档案。
    const deleteButton = Array.from(
      document.querySelectorAll<HTMLButtonElement>(`.${path}-drawer-footer button`),
    ).find((button) => button.textContent?.trim() === '删除')!
    const drawer = document.querySelector(`.${path}-drawer`)!
    const getDialog = () =>
      document.querySelector('[role="dialog"][aria-labelledby$="DeleteTitle"]')!
    expect(deleteButton.disabled).toBe(false)
    deleteButton.focus()
    deleteButton.click()
    await flushPromises()
    expect(document.querySelector(`.${path}-drawer`)).toBe(drawer)
    expect(getDialog().contains(document.activeElement)).toBe(true)
    getDialog().querySelector<HTMLButtonElement>('button.secondary-button')!.click()
    await flushPromises()
    expect(getDialog()).toBeNull()
    expect(document.querySelector(`.${path}-drawer`)).toBe(drawer)
    expect(document.activeElement).toBe(deleteButton)
    expect(deleteRequests).toEqual([])

    deleteButton.click()
    await flushPromises()
    const dialog = getDialog()
    expect(dialog.textContent).toContain(target.name)
    expect(dialog.textContent).not.toContain(other.name)
    dialog.querySelector<HTMLInputElement>('input[type="checkbox"]')!.click()
    const confirmButton = dialog.querySelector<HTMLButtonElement>('button.danger-button')!
    confirmButton.click()
    await flushPromises()
    expect(getDialog().textContent).toContain('该档案仍被作品引用')
    expect(document.querySelector(`.${path}-drawer`)).toBe(drawer)
    expect(deleteRequests).toEqual([[target.id]])

    rejectDelete = false
    confirmButton.click()
    await flushPromises()
    expect(deleteRequests).toEqual([[target.id], [target.id]])
    expect(getDialog()).toBeNull()
    expect(document.body.querySelector(`.${path}-drawer-footer`)).toBeNull()
    expect(wrapper.text()).toContain(other.name)
    expect(wrapper.text()).not.toContain(target.name)
    wrapper.unmount()
  })

  // 在实际工作台路由验证档案规则、接口组合参数和只命中无引用的结果。
  it('人物、公司和系列质检默认同时检查同名和无引用，支持调整规则及翻页', async () => {
    const queries: URLSearchParams[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: string | URL | Request) => {
        const url = new URL(String(input), 'http://localhost')
        let data: unknown = []
        if (url.pathname === '/api/data-quality/page') {
          const params = url.searchParams
          queries.push(params)
          const targetType = params.get('targetType')
          const codes = params.get('ruleCodes')?.split(',') ?? []
          const duplicate = codes.includes('SAME_NAME_REVIEW')
          const archive = ['PERSON', 'COMPANY', 'SERIES'].includes(targetType ?? '')
          data = {
            pageNum: Number(params.get('pageNum')),
            pageSize: Number(params.get('pageSize')),
            pages: archive ? 2 : 0,
            total: archive ? 25 : 0,
            checkedAt: null,
            summary: { scopeTotal: 40, ruleCounts: { SAME_NAME_REVIEW: 25, UNREFERENCED: 30 } },
            rows: archive
              ? [
                  {
                    targetType,
                    targetId: 17,
                    name: '测试档案',
                    description: null,
                    updatedAt: null,
                    duplicateCount: duplicate ? 2 : null,
                    issues: codes.map((code) => ({
                      code,
                      message: code === 'UNREFERENCED' ? '无引用' : '同名待核对',
                    })),
                  },
                ]
              : [],
          }
        }
        return { ok: true, status: 200, json: async () => ({ code: 200, data }) }
      }),
    )
    sessionStorage.setItem(
      'acgbox-user',
      JSON.stringify({ id: 1, username: 'admin', role: 'ADMIN' }),
    )
    await router.push('/admin/data-quality')
    const wrapper = mount(App, { attachTo: document.body, global: { plugins: [router] } })
    await vi.dynamicImportSettled()
    await flushPromises()
    const lastQuery = () => Object.fromEntries(queries.slice(-1)[0]!)
    const rule = (code: string) => wrapper.get(`input[type="checkbox"][value="${code}"]`)
    const switchTarget = async (label: string) => {
      await wrapper
        .get('.quality-filters')
        .findAll('.segmented-control button')
        .find((button) => button.text() === label)!
        .trigger('click')
      await flushPromises()
    }
    const check = async () => {
      await wrapper.get('.quality-panel').trigger('submit')
      await flushPromises()
    }
    expect(lastQuery().targetType).toBe('ANIME')
    expect(wrapper.find('input[value="UNREFERENCED"]').exists()).toBe(false)

    for (const [targetType, label] of [
      ['PERSON', '人物'],
      ['COMPANY', '公司'],
      ['SERIES', '系列'],
    ]) {
      await switchTarget(label!)
      expect(lastQuery()).toMatchObject({
        targetType,
        ruleCodes: 'SAME_NAME_REVIEW,UNREFERENCED',
        matchMode: 'ANY',
      })
      await rule('SAME_NAME_REVIEW').setValue(false)
      await check()
      expect(lastQuery()).toMatchObject({
        targetType,
        ruleCodes: 'UNREFERENCED',
        matchMode: 'ANY',
        pageNum: '1',
      })
      expect(wrapper.get('.quality-issues').text()).toBe('无引用')
      expect(wrapper.find('.quality-person .quality-id').exists()).toBe(false)
      expect(
        wrapper
          .get('.quality-counts')
          .findAll('dl')
          .map((count) => count.text()),
      ).toEqual(['同名待核对25', '无引用30'])
    }
    await rule('SAME_NAME_REVIEW').setValue(true)
    await wrapper.get('input[value="ALL"]').setValue(true)
    await wrapper.get('#qualityKeyword').setValue(' 测试 ')
    await check()
    expect(lastQuery()).toMatchObject({
      targetType: 'SERIES',
      keyword: '测试',
      matchMode: 'ALL',
      pageNum: '1',
    })
    expect(lastQuery().ruleCodes?.split(',').sort()).toEqual(['SAME_NAME_REVIEW', 'UNREFERENCED'])
    expect(
      wrapper
        .get('.quality-issues')
        .findAll('span')
        .map((issue) => issue.text()),
    ).toEqual(['无引用', '同名待核对 · 2 个'])
    await wrapper.get('button[aria-label="下一页"]').trigger('click')
    await flushPromises()
    expect(lastQuery()).toMatchObject({ keyword: '测试', matchMode: 'ALL', pageNum: '2' })

    await switchTarget('书籍')
    expect(lastQuery().targetType).toBe('BOOK')
    expect(lastQuery().ruleCodes).not.toContain('UNREFERENCED')
    expect(wrapper.find('input[value="UNREFERENCED"]').exists()).toBe(false)
  })

  it('点击动画列表名称在当前页面打开详情抽屉', async () => {
    stubCatalogRequests(true)
    await router.push('/admin/dashboard')
    const wrapper = mount(App, { attachTo: document.body, global: { plugins: [router] } })
    await openAnimeList(wrapper)

    const tabCount = wrapper.findAll('.workspace-tab').length
    await wrapper.find('.anime-table .work-title').trigger('click')
    await flushPromises()

    expect(document.body.querySelector('.anime-crud-drawer')?.textContent).toContain('测试动画')
    expect(document.body.querySelector('.anime-crud-drawer')?.textContent).toContain('未关联系列')
    expect(seriesWorksQueries()).toHaveLength(0)
    expect(router.currentRoute.value.path).toBe('/admin/anime')
    expect(wrapper.findAll('.workspace-tab')).toHaveLength(tabCount)
    wrapper.unmount()
  })

  it('从详情文字拖到遮罩松手时保留抽屉，直接点击遮罩时关闭', async () => {
    stubCatalogRequests(true)
    await router.push('/admin/dashboard')
    const wrapper = mount(App, { attachTo: document.body, global: { plugins: [router] } })
    try {
      await openAnimeList(wrapper)
      await wrapper.get('.anime-table .work-title').trigger('click')
      await flushPromises()

      const backdrop = document.querySelector<HTMLElement>('.anime-crud-backdrop')!
      const title = backdrop.querySelector('h2')!
      const press = (target: Element, type: 'pointerdown' | 'pointerup') => {
        target.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 1, button: 0 }))
      }
      const clickBackdrop = () =>
        backdrop.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }))

      // 浏览器可将跨元素手势的 click 派发给共同祖先，也就是遮罩本身。
      press(title, 'pointerdown')
      press(backdrop, 'pointerup')
      clickBackdrop()
      await flushPromises()
      expect(backdrop.isConnected).toBe(true)

      press(backdrop, 'pointerdown')
      press(title, 'pointerup')
      clickBackdrop()
      await flushPromises()
      expect(backdrop.isConnected).toBe(true)

      press(backdrop, 'pointerdown')
      press(backdrop, 'pointerup')
      clickBackdrop()
      await flushPromises()
      expect(backdrop.isConnected).toBe(false)
    } finally {
      wrapper.unmount()
    }
  })

  it('系列作品在新标签打开，返回原动画标签时仍能查看原详情', async () => {
    stubCatalogRequests(true, true)
    sessionStorage.setItem('acgbox-user', JSON.stringify({ id: 1, username: 'admin', role: 'ADMIN' }))
    await router.push('/admin/dashboard')
    const wrapper = mount(App, { attachTo: document.body, global: { plugins: [router] } })
    await openAnimeList(wrapper)
    const originalTab = wrapper.get('.workspace-tab.active')
    const originalPath = router.currentRoute.value.fullPath
    await wrapper.find('.anime-table .work-title').trigger('click')
    await flushPromises()
    // 已打开的旧抽屉随标签缓存，查询当前可见抽屉。
    const drawer = () => document.querySelector<HTMLElement>(
      '.anime-crud-backdrop:not([style*="display: none"]) .anime-crud-drawer',
    )
    const series = () => drawer()?.querySelector<HTMLElement>('.series-works')!
    // 两类详情按真实返回值显示隐藏状态，不因跨类型切换改为公开。
    expect(drawer()?.querySelector('.anime-detail-badges .work-visibility-badge')?.textContent?.trim()).toBe('隐藏')
    expect(series().textContent).toContain('测试系列说明')
    expect(series().querySelector('[aria-current]')?.textContent).toContain('测试动画')
    expect(series().textContent).toContain('轻小说')
    expect(seriesWorksQueries()[0]?.pathname).toBe('/api/series/7/works')
    expect(seriesWorksQueries()[0]?.search).toBe('?pageNum=1&pageSize=20')

    series().querySelector<HTMLButtonElement>('[aria-label="下一页系列作品"]')!.click()
    await flushPromises()
    expect(series().textContent).toContain('测试系列续作')
    expect(series().textContent).toContain('日期未填写')
    expect(seriesWorksQueries().slice(-1)[0]?.search).toBe('?pageNum=2&pageSize=20')
    series().querySelector<HTMLButtonElement>('[aria-label="系列作品每页条数"]')!.click()
    await flushPromises()
    Array.from(series().querySelectorAll<HTMLButtonElement>('[role="option"]'))
      .find((option) => option.textContent?.trim() === '10 条')!
      .click()
    await flushPromises()
    expect(seriesWorksQueries().slice(-1)[0]?.search).toBe('?pageNum=1&pageSize=10')

    series().querySelector<HTMLButtonElement>('[aria-label="查看书籍详情：测试系列原作"]')!.click()
    await vi.waitFor(() => expect(router.currentRoute.value.path).toBe('/admin/book'))
    await vi.dynamicImportSettled()
    await vi.waitFor(() =>
      expect(series()?.querySelector('[aria-current]')?.textContent ?? '').toContain('测试系列原作'),
    )
    expect(router.currentRoute.value.path).toBe('/admin/book')
    await vi.waitFor(() =>
      expect(wrapper.get('.book-management-page [data-linked-row-selected]').text()).toContain(
        '测试系列原作',
      ),
    )
    expect(drawer()?.querySelector('.anime-detail-badges .work-visibility-badge')?.textContent?.trim()).toBe('隐藏')
    const tabCount = wrapper.findAll('.workspace-tab').length
    series().querySelector<HTMLButtonElement>('[aria-label="查看动画详情：测试动画"]')!.click()
    await vi.waitFor(() =>
      expect(series()?.querySelector('[aria-current]')?.textContent ?? '').toContain('测试动画'),
    )
    expect(router.currentRoute.value.path).toBe('/admin/anime')
    expect(wrapper.findAll('.workspace-tab')).toHaveLength(tabCount + 1)

    series().querySelector<HTMLButtonElement>('[aria-label="下一页系列作品"]')!.click()
    await flushPromises()
    series().querySelector<HTMLButtonElement>('[aria-label="查看动画详情：测试系列续作"]')!.click()
    await vi.waitFor(() =>
      expect(drawer()?.querySelector('.anime-detail-title-copy h2')?.textContent).toBe('测试系列续作'),
    )
    expect(router.currentRoute.value.path).toBe('/admin/anime')
    expect(wrapper.findAll('.workspace-tab')).toHaveLength(tabCount + 2)
    expect(wrapper.get('[data-linked-row-selected]').text()).toContain('测试系列续作')
    await originalTab.get('.workspace-tab-main').trigger('click')
    await vi.waitFor(() => expect(router.currentRoute.value.fullPath).toBe(originalPath))
    expect(drawer()?.querySelector('.anime-detail-title-copy h2')?.textContent).toBe('测试动画')
    expect(series().textContent).toContain('测试系列原作')
    expect(
      vi.mocked(fetch).mock.calls.some(([input]) => String(input).endsWith('/series/7')),
    ).toBe(false)
    wrapper.unmount()
  })

  it('系列局部请求失败时保留动画详情并允许单独重试', async () => {
    stubCatalogRequests(true, true, false, true)
    await router.push('/admin/dashboard')
    const wrapper = mount(App, { attachTo: document.body, global: { plugins: [router] } })
    await openAnimeList(wrapper)
    await wrapper.find('.anime-table .work-title').trigger('click')
    await flushPromises()
    const drawer = document.querySelector('.anime-crud-drawer')!
    expect(drawer.querySelector('.anime-detail-title-copy h2')?.textContent).toBe('测试动画')
    const error = drawer.querySelector('.series-works [role="alert"]')!
    expect(error.textContent).toContain('系列作品暂时无法读取')
    error.querySelector<HTMLButtonElement>('button')!.click()
    await flushPromises()
    expect(seriesWorksQueries().map((url) => url.searchParams.get('pageNum'))).toEqual(['1', '1'])
    expect(
      vi.mocked(fetch).mock.calls.filter(([input]) => String(input).endsWith('/anime/15')),
    ).toHaveLength(1)
    wrapper.unmount()
  })

  it('关联内容新开标签并定位到另一页的同名系列', async ({ onTestFinished }) => {
    stubCatalogRequests(true, true)
    // DOM 测试环境没有实际滚动，记录浏览器会滚动到的元素。
    const scrollDescriptor = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollIntoView')
    const scrolledRows: string[] = []
    Object.defineProperty(Element.prototype, 'scrollIntoView', {
      configurable: true,
      value(this: Element) {
        const id = this.getAttribute('data-work-row')
        if (id) scrolledRows.push(id)
      },
    })
    onTestFinished(() => {
      if (scrollDescriptor) Object.defineProperty(Element.prototype, 'scrollIntoView', scrollDescriptor)
      else Reflect.deleteProperty(Element.prototype, 'scrollIntoView')
    })
    await router.push('/admin/dashboard')
    const wrapper = mount(App, { attachTo: document.body, global: { plugins: [router] } })

    await openAnimeList(wrapper)
    const workspaceTab = wrapper.find('.workspace-tab.active').element
    await wrapper.find('button[aria-label="查看 测试动画"]').trigger('click')
    await flushPromises()
    document.querySelector<HTMLButtonElement>('.anime-detail-series-link')?.click()
    await vi.waitFor(() => expect(router.currentRoute.value.path).toBe('/admin/series'))
    await flushPromises()

    expect(wrapper.findAll('.workspace-tab')).toHaveLength(3)
    expect(wrapper.find('.workspace-tab.active').element).not.toBe(workspaceTab)
    expect(wrapper.find('.workspace-tab.active').text()).toContain('系列管理')
    expect(router.currentRoute.value.query.name).toBe('测试动画系列')
    expect(router.currentRoute.value.query.detail).toBe('7')
    expect((wrapper.find('.series-search input').element as HTMLInputElement).value).toBe(
      '测试动画系列',
    )
    const fetchMock = vi.mocked(fetch)
    expect(
      fetchMock.mock.calls.some(([input]) => {
        const url = new URL(String(input), 'http://localhost')
        return (
          url.pathname.endsWith('/series/page') &&
          url.searchParams.get('name') === '测试动画系列' &&
          url.searchParams.get('pageNum') === '1'
        )
      }),
    ).toBe(true)
    await vi.waitFor(() =>
      expect(wrapper.get('[data-linked-row-selected]').attributes('data-work-row')).toBe('7'),
    )
    expect(
      fetchMock.mock.calls.some(([input]) => {
        const url = new URL(String(input), 'http://localhost')
        return url.pathname.endsWith('/series/page') && url.searchParams.get('pageNum') === '2'
      }),
    ).toBe(true)
    expect(document.querySelector('.series-drawer')?.textContent).toContain('测试系列说明')
    document.querySelector<HTMLButtonElement>('.series-drawer .related-anime-name')!.click()
    await vi.waitFor(() => expect(router.currentRoute.value.path).toBe('/admin/anime'))
    await flushPromises()

    expect(wrapper.findAll('.workspace-tab')).toHaveLength(4)
    expect(wrapper.find('.workspace-tab.active').element).not.toBe(workspaceTab)
    expect(wrapper.find('.workspace-tab.active').text()).toContain('动画管理')
    expect(router.currentRoute.value.query.keyword).toBe('测试动画')
    expect(router.currentRoute.value.query.detail).toBe('15')
    expect(wrapper.get('[data-linked-row-selected]').text()).toContain('测试动画')
    expect(scrolledRows).toEqual(['7', '15'])
    expect(
      (wrapper.find('input[placeholder="输入动画名称、别名或系列"]').element as HTMLInputElement)
        .value,
    ).toBe('测试动画')
    expect(
      fetchMock.mock.calls.some(([input]) => {
        const url = new URL(String(input), 'http://localhost')
        return (
          url.pathname.endsWith('/anime/page') &&
          url.searchParams.get('keyword') === '测试动画' &&
          url.searchParams.get('pageNum') === '1'
        )
      }),
    ).toBe(true)
    wrapper.unmount()
  })

  it('动画与公司详情双向跳转时新开标签并按名称从第一页搜索', async () => {
    stubCatalogRequests(true, false, true)
    await router.push('/admin/dashboard')
    const wrapper = mount(App, { attachTo: document.body, global: { plugins: [router] } })

    await openAnimeList(wrapper)
    const workspaceTab = wrapper.find('.workspace-tab.active').element
    await wrapper.find('button[aria-label="查看 测试动画"]').trigger('click')
    await flushPromises()
    document.querySelector<HTMLButtonElement>('.anime-detail-company-link')?.click()
    await vi.waitFor(() => expect(router.currentRoute.value.path).toBe('/admin/companies'))
    await flushPromises()

    expect(wrapper.findAll('.workspace-tab')).toHaveLength(3)
    expect(wrapper.find('.workspace-tab.active').element).not.toBe(workspaceTab)
    expect(router.currentRoute.value.query.name).toBe('测试公司')
    expect((wrapper.find('.companies-search input').element as HTMLInputElement).value).toBe(
      '测试公司',
    )
    const fetchMock = vi.mocked(fetch)
    expect(
      fetchMock.mock.calls.some(([input]) => {
        const url = new URL(String(input), 'http://localhost')
        return (
          url.pathname.endsWith('/companies/page') &&
          url.searchParams.get('name') === '测试公司' &&
          url.searchParams.get('pageNum') === '1'
        )
      }),
    ).toBe(true)

    expect(wrapper.get('[data-linked-row-selected]').text()).toContain('测试公司')
    document
      .querySelector<HTMLButtonElement>('.companies-association-anime .related-anime-name')!
      .click()
    await vi.waitFor(() => expect(router.currentRoute.value.path).toBe('/admin/anime'))
    await flushPromises()

    expect(wrapper.findAll('.workspace-tab')).toHaveLength(4)
    expect(wrapper.find('.workspace-tab.active').element).not.toBe(workspaceTab)
    expect(router.currentRoute.value.query.keyword).toBe('测试动画')
    expect(
      (wrapper.find('input[placeholder="输入动画名称、别名或系列"]').element as HTMLInputElement)
        .value,
    ).toBe('测试动画')
    expect(
      fetchMock.mock.calls.some(([input]) => {
        const url = new URL(String(input), 'http://localhost')
        return (
          url.pathname.endsWith('/anime/page') &&
          url.searchParams.get('keyword') === '测试动画' &&
          url.searchParams.get('pageNum') === '1'
        )
      }),
    ).toBe(true)
    wrapper.unmount()
  })

  it('顶部标签切回动画管理时只刷新当前实例的资料列表', async () => {
    stubCatalogRequests()
    await router.push('/admin/dashboard')
    const wrapper = mount(App, { attachTo: document.body, global: { plugins: [router] } })

    await openAnimeList(wrapper)
    const fetchMock = vi.mocked(fetch)
    const countRequests = (suffix: string) =>
      fetchMock.mock.calls.filter(([input]) =>
        new URL(String(input), 'http://localhost').pathname.endsWith(suffix),
      ).length
    const listCount = countRequests('/anime/page')
    const catalogCount = countRequests('/broadcast-type/list')
    await wrapper.find('input[placeholder="输入动画名称、别名或系列"]').setValue('保留的筛选输入')

    await wrapper.find('.workspace-tab-main[href="/admin/dashboard"]').trigger('click')
    await flushPromises()
    expect(countRequests('/anime/page')).toBe(listCount)
    await wrapper.find('.workspace-tab-main[href="/admin/anime"]').trigger('click')
    await flushPromises()

    expect(
      (wrapper.find('input[placeholder="输入动画名称、别名或系列"]').element as HTMLInputElement)
        .value,
    ).toBe('保留的筛选输入')
    expect(countRequests('/anime/page')).toBe(listCount + 1)
    expect(countRequests('/broadcast-type/list')).toBe(catalogCount)
    wrapper.unmount()
  })

  it('菜单重复打开独立实例，标签切换保留输入，关闭后新建空实例', async () => {
    stubCatalogRequests()
    await router.push('/admin/dashboard')
    const wrapper = mount(App, { attachTo: document.body, global: { plugins: [router] } })

    await openAnimeList(wrapper)
    await wrapper.find('input[placeholder="输入动画名称、别名或系列"]').setValue('第一标签')

    await openAnimeList(wrapper)
    expect(wrapper.findAll('.workspace-tab')).toHaveLength(3)
    expect(wrapper.find('.workspace-tab.active').text()).toContain('动画管理(2)')
    expect(
      (wrapper.find('input[placeholder="输入动画名称、别名或系列"]').element as HTMLInputElement)
        .value,
    ).toBe('')
    await wrapper.find('input[placeholder="输入动画名称、别名或系列"]').setValue('第二标签')

    const firstTab = wrapper
      .findAll('.workspace-tab')
      .find((tab) => tab.find('.workspace-tab-main').text() === '动画管理')
    await firstTab?.find('.workspace-tab-main').trigger('click')
    await flushPromises()
    expect(
      (wrapper.find('input[placeholder="输入动画名称、别名或系列"]').element as HTMLInputElement)
        .value,
    ).toBe('第一标签')

    await wrapper.find('button[aria-label="关闭 动画管理(2)"]').trigger('click')
    await flushPromises()
    await openAnimeList(wrapper)
    expect(
      (wrapper.find('input[placeholder="输入动画名称、别名或系列"]').element as HTMLInputElement)
        .value,
    ).toBe('')

    await wrapper.find('a.nav-item[href="/admin/dashboard"]').trigger('click')
    await wrapper.find('a.nav-item[href="/admin/dashboard"]').trigger('click')
    await flushPromises()
    expect(
      wrapper.findAll('.workspace-tab').filter((tab) => tab.text().includes('数据概览')),
    ).toHaveLength(1)
    wrapper.unmount()
  })

  it('未保存的新增动画阻止单个及批量关闭，确认后才销毁实例', async () => {
    stubCatalogRequests()
    await router.push('/admin/anime')
    const wrapper = mount(App, { attachTo: document.body, global: { plugins: [router] } })
    await router.push('/admin/anime/create')
    await flushPromises()
    await wrapper.find('input[placeholder="输入正式名称"]').setValue('未保存作品')
    // 公开开关与其他草稿字段一起由工作区实例保留。
    await wrapper.get('[role="switch"][aria-label="公开展示"]').trigger('click')

    await wrapper.find('button[aria-label="关闭 新增动画"]').trigger('click')
    await flushPromises()
    expect(document.querySelector('.workspace-close-layer')).not.toBeNull()
    document.querySelector<HTMLButtonElement>('.workspace-close-layer .secondary-button')?.click()
    await flushPromises()
    expect(
      (wrapper.find('input[placeholder="输入正式名称"]').element as HTMLInputElement).value,
    ).toBe('未保存作品')

    await router.push('/admin/anime')
    await flushPromises()
    await wrapper.find('button[aria-label="关闭其他页面标签"]').trigger('click')
    await flushPromises()
    expect(wrapper.find('.workspace-tab.active').text()).toContain('新增动画')
    expect(wrapper.get('[role="switch"][aria-label="公开展示"]').attributes('aria-checked')).toBe('false')
    expect(document.querySelector('.workspace-close-layer')?.textContent).toContain('新增动画')
    document.querySelector<HTMLButtonElement>('.workspace-close-layer .secondary-button')?.click()
    await flushPromises()
    expect(wrapper.findAll('.workspace-tab')).toHaveLength(3)

    await router.push('/admin/anime')
    await flushPromises()
    await wrapper.find('button[aria-label="关闭其他页面标签"]').trigger('click')
    await flushPromises()
    document.querySelector<HTMLButtonElement>('.workspace-close-layer .primary-button')?.click()
    await flushPromises()
    expect(wrapper.findAll('.workspace-tab')).toHaveLength(2)
    expect(router.currentRoute.value.path).toBe('/admin/anime')
    wrapper.unmount()
  })

  it('编辑抽屉随标签隐藏并恢复，关闭标签前检查未保存修改', async () => {
    stubCatalogRequests(true)
    await router.push('/admin/dashboard')
    const wrapper = mount(App, { attachTo: document.body, global: { plugins: [router] } })
    await openAnimeList(wrapper)
    await wrapper.find('button[aria-label="编辑 测试动画"]').trigger('click')
    await flushPromises()

    const editInput = document.querySelector<HTMLInputElement>(
      '.anime-crud-drawer input[placeholder="输入正式名称"]',
    )!
    editInput.value = '修改后的动画'
    editInput.dispatchEvent(new Event('input', { bubbles: true }))
    await flushPromises()
    expect(document.body.style.overflow).toBe('hidden')

    await wrapper.find('.workspace-tab-main[href="/admin/dashboard"]').trigger('click')
    await flushPromises()
    expect(getComputedStyle(document.querySelector('.anime-crud-backdrop')!).display).toBe('none')
    expect(document.body.style.overflow).not.toBe('hidden')

    await wrapper.find('button[aria-label="关闭 动画管理"]').trigger('click')
    await flushPromises()
    expect(wrapper.find('.workspace-tab.active').text()).toContain('动画管理')
    expect(document.querySelector('.workspace-close-layer')).not.toBeNull()
    expect(
      document.querySelector<HTMLInputElement>(
        '.anime-crud-drawer input[placeholder="输入正式名称"]',
      )?.value,
    ).toBe('修改后的动画')

    document.querySelector<HTMLButtonElement>('.workspace-close-layer .primary-button')?.click()
    await flushPromises()
    expect(wrapper.findAll('.workspace-tab')).toHaveLength(1)
    expect(document.body.style.overflow).not.toBe('hidden')
    wrapper.unmount()
  })

  it('未填写的新建页直接关闭，批量关闭会列出所有未保存页面', async () => {
    stubCatalogRequests()
    await router.push('/admin/dashboard')
    const wrapper = mount(App, { attachTo: document.body, global: { plugins: [router] } })

    await router.push('/admin/anime/create')
    await flushPromises()
    await wrapper.find('button[aria-label="关闭 新增动画"]').trigger('click')
    await flushPromises()
    expect(document.querySelector('.workspace-close-layer')).toBeNull()
    expect(wrapper.findAll('.workspace-tab')).toHaveLength(1)

    await router.push('/admin/anime/create')
    await flushPromises()
    await wrapper.find('input[placeholder="输入正式名称"]').setValue('第一部')
    await router.push('/admin/anime/create?__workspaceTab=second')
    await flushPromises()
    await wrapper.find('input[placeholder="输入正式名称"]').setValue('第二部')

    const firstCreateTab = wrapper
      .findAll('.workspace-tab')
      .find((tab) => tab.find('.workspace-tab-main').text() === '新增动画')
    await firstCreateTab?.find('.workspace-tab-main').trigger('click')
    await flushPromises()
    expect(
      (wrapper.find('input[placeholder="输入正式名称"]').element as HTMLInputElement).value,
    ).toBe('第一部')
    await wrapper.find('.workspace-tab-main[title="新增动画(2)"]').trigger('click')
    await flushPromises()
    expect(
      (wrapper.find('input[placeholder="输入正式名称"]').element as HTMLInputElement).value,
    ).toBe('第二部')
    await router.push('/admin/dashboard')
    await flushPromises()

    await wrapper.find('button[aria-label="关闭其他页面标签"]').trigger('click')
    await flushPromises()
    const warning = document.querySelector('.workspace-close-layer')?.textContent ?? ''
    expect(warning).toContain('新增动画')
    expect(warning).toContain('新增动画(2)')
    document.querySelector<HTMLButtonElement>('.workspace-close-layer .secondary-button')?.click()
    await flushPromises()
    expect(wrapper.findAll('.workspace-tab')).toHaveLength(3)
    wrapper.unmount()
  })

  it('只打开编辑抽屉而未修改资料时可直接关闭标签', async () => {
    stubCatalogRequests(true)
    await router.push('/admin/dashboard')
    const wrapper = mount(App, { attachTo: document.body, global: { plugins: [router] } })
    await openAnimeList(wrapper)
    await wrapper.find('button[aria-label="编辑 测试动画"]').trigger('click')
    await flushPromises()

    await wrapper.find('button[aria-label="关闭 动画管理"]').trigger('click')
    await flushPromises()
    expect(document.querySelector('.workspace-close-layer')).toBeNull()
    expect(wrapper.findAll('.workspace-tab')).toHaveLength(1)
    expect(document.body.style.overflow).not.toBe('hidden')
    wrapper.unmount()
  })

  it('确认取消新增后返回最近使用的动画管理实例，不新开管理标签', async () => {
    stubCatalogRequests()
    await router.push('/admin/dashboard')
    const wrapper = mount(App, { attachTo: document.body, global: { plugins: [router] } })
    await openAnimeList(wrapper)
    await openAnimeList(wrapper)
    const animeTabPath = router.currentRoute.value.fullPath
    await wrapper.get('input[placeholder="输入动画名称、别名或系列"]').setValue('保留的筛选输入')
    await router.push('/admin/anime/create')
    await flushPromises()
    await wrapper.find('input[placeholder="输入正式名称"]').setValue('未保存的动画')

    await wrapper.find('.anime-editor-footer .secondary-button').trigger('click')
    await flushPromises()
    expect(document.querySelector('.anime-confirm-backdrop')).not.toBeNull()
    document.querySelector<HTMLButtonElement>('.anime-confirm-actions .primary-button')?.click()
    await flushPromises()

    expect(router.currentRoute.value.fullPath).toBe(animeTabPath)
    expect(
      (wrapper.get('input[placeholder="输入动画名称、别名或系列"]').element as HTMLInputElement)
        .value,
    ).toBe('保留的筛选输入')
    expect(wrapper.findAll('.workspace-tab')).toHaveLength(3)
    expect(wrapper.find('button[aria-label="关闭 新增动画"]').exists()).toBe(false)
    expect(
      wrapper.findAll('.workspace-tab').filter((tab) => tab.text().includes('动画管理')),
    ).toHaveLength(2)
    wrapper.unmount()
  })

  it('没有动画管理标签时，确认取消新增后只创建一个管理标签', async () => {
    stubCatalogRequests()
    await router.push('/admin/dashboard')
    const wrapper = mount(App, { attachTo: document.body, global: { plugins: [router] } })
    await router.push('/admin/anime/create')
    await flushPromises()

    await wrapper.find('.anime-editor-footer .secondary-button').trigger('click')
    await flushPromises()
    document.querySelector<HTMLButtonElement>('.anime-confirm-actions .primary-button')?.click()
    await flushPromises()

    expect(router.currentRoute.value.path).toBe('/admin/anime')
    expect(wrapper.findAll('.workspace-tab')).toHaveLength(2)
    expect(wrapper.find('button[aria-label="关闭 新增动画"]').exists()).toBe(false)
    expect(
      wrapper.findAll('.workspace-tab').filter((tab) => tab.text().includes('动画管理')),
    ).toHaveLength(1)
    wrapper.unmount()
  })

  it('提交期间阻止关闭，保存成功后关闭新增标签并返回已有动画管理', async () => {
    let finishSave!: (response: unknown) => void
    const saveResponse = new Promise<unknown>((resolve) => {
      finishSave = resolve
    })
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: string | URL | Request) => {
        const path = new URL(String(input), 'http://localhost').pathname
        if (path.endsWith('/anime/create')) return saveResponse
        let data: unknown = []
        if (path.endsWith('/broadcast-type/list')) data = [{ id: 1, name: 'TV' }]
        else if (path.endsWith('/adaptation-type/list')) data = [{ id: 1, name: '原创' }]
        else if (path.endsWith('/region/list')) data = [{ id: 1, name: '日本' }]
        else if (path.endsWith('/page'))
          data = { pageNum: 1, pageSize: 10, total: 0, pages: 0, rows: [] }
        return {
          ok: true,
          status: 200,
          json: async () => ({ code: 200, message: '操作成功', data }),
        }
      }),
    )

    await router.push('/admin/anime')
    const wrapper = mount(App, { attachTo: document.body, global: { plugins: [router] } })
    await flushPromises()
    await wrapper.get('input[placeholder="输入动画名称、别名或系列"]').setValue('保留的筛选输入')
    await router.push('/admin/anime/create')
    await flushPromises()
    await wrapper.find('input[placeholder="输入正式名称"]').setValue('准备保存的动画')
    for (const id of ['animeBroadcastType', 'animeAdaptationType', 'animeRegion', 'animeStatus']) {
      await wrapper.find(`#${id}`).trigger('click')
      await wrapper.find('.archive-select-menu .archive-select-option').trigger('click')
    }
    await wrapper.find('#animeAirDate').setValue('2026-09-26')
    await wrapper.find('.anime-editor-actions button[type="submit"]').trigger('click')
    await flushPromises()
    document.querySelector<HTMLButtonElement>('.anime-confirm-backdrop .primary-button')?.click()
    await flushPromises()

    await wrapper.find('button[aria-label="关闭 新增动画"]').trigger('click')
    await flushPromises()
    expect(document.querySelector('.workspace-close-layer')?.textContent).toContain('正在提交')
    expect(wrapper.findAll('.workspace-tab')).toHaveLength(3)
    document.querySelector<HTMLButtonElement>('.workspace-close-layer .secondary-button')?.click()
    await flushPromises()
    await wrapper.find('.workspace-tab-main[href="/admin/dashboard"]').trigger('click')
    await flushPromises()

    finishSave({
      ok: true,
      status: 200,
      json: async () => ({
        code: 200,
        message: '操作成功',
        data: { id: 16, name: '准备保存的动画' },
      }),
    })
    await flushPromises()
    expect(document.querySelector('.workspace-close-layer')).toBeNull()
    expect(router.currentRoute.value.path).toBe('/admin/anime')
    expect(wrapper.findAll('.workspace-tab')).toHaveLength(2)
    expect(wrapper.find('button[aria-label="关闭 新增动画"]').exists()).toBe(false)
    expect(
      (wrapper.get('input[placeholder="输入动画名称、别名或系列"]').element as HTMLInputElement)
        .value,
    ).toBe('保留的筛选输入')
    wrapper.unmount()
  })
})
