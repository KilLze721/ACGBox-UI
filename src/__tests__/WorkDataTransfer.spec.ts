import { flushPromises, mount } from '@vue/test-utils'
import { expect, it, vi } from 'vitest'
import WorkDataTransfer from '@/components/admin/WorkDataTransfer.vue'

// 用虚构预览复现 V2 明细表追加一条职责以及全重复的用户流程。
it.each([['ANIME', 1], ['BOOK', 2], ['BOOK', 0]] as const)('%s 预览 %i 条新增人物关系', async (targetType, count) => {
  const batch = {
    targetType,
    importToken: 'test',
    mode: 'APPEND_RELATIONS',
    workCount: 348,
    skippedCount: 357,
  }
  const fetch = vi.fn(async (url: string, init: RequestInit) => {
    let data
    if (url.endsWith('/relations/preview')) {
      expect(url).toContain('/' + targetType.toLowerCase() + '/import/')
      expect((init.body as FormData).getAll('relationTypes')).toEqual(['PERSON'])
      data = {
        ...batch,
        relationTypes: ['PERSON'],
        relationCount: count,
        errorCount: 0,
        warningCount: 0,
        rows: Array.from({ length: 348 }, (_, i) => ({
          row: i + 2, rowKey: 'W' + String(i + 1).padStart(3, '0'),
          data: { name: i === 124 ? '葬送的芙莉莲' : '测试作品',
            changes: i === 124 ? ['人物：测试人物（系列构成）', '人物：另一人物（监督）'].slice(0, count) : [] },
        })),
        errors: [],
        warnings: [],
      }
    } else if (url.endsWith('/commit'))
      data = { ...batch, status: 'SUCCEEDED', addedRelationCount: count }
    else if (url.endsWith('/cancel')) data = { ...batch, status: 'CANCELLED' }
    else throw new Error('意外的请求路径')
    return new Response(JSON.stringify({ code: 200, data }))
  })
  vi.stubGlobal('fetch', fetch)
  const page = mount(WorkDataTransfer, {
    props: { targetType, selectedIds: [], filters: {}, summary: '' },
    global: { stubs: { teleport: true } },
  })
  const button = (name: string) => page.findAll('button').find((item) => item.text() === name)!
  try {
    await button('批量导入').trigger('click')
    await page.findAll('input[type=radio]')[1]!.setValue(true)
    const file = page.get('input[type=file]')
    Object.defineProperty(file.element, 'files', { value: [new File(['test'], '作品.xlsx')] })
    await file.trigger('change')
    expect(button('上传并预览').element.disabled).toBe(true)
    await page.get('fieldset input[type=checkbox]').setValue(true)
    await button('上传并预览').trigger('click')
    await flushPromises()
    expect(page.text()).toContain('已跳过 357 条')
    if (count) {
      expect(page.findAll('.transfer-counts strong').map(node => node.text())).toEqual(['348 部', '1 部', count + ' 条', '357 条'])
      const changed = page.get('details.transfer-row[open]')
      expect(changed.text()).toContain('葬送的芙莉莲')
      expect(changed.text()).toContain('W125')
      expect(changed.text()).toContain('人物：测试人物（系列构成）')
      await page.get('.transfer-ack input').setValue(true)
      await button('显示全部').trigger('click')
      expect(page.text()).toContain('1 / 35')
      expect(page.get('.transfer-row').text()).toContain('无新增')
      await button('下一页').trigger('click')
      await button('只看变化').trigger('click')
      expect(page.text()).toContain('1 / 1')
      expect(page.get('.transfer-row').text()).toContain('W125')
      await button('确认追加关联').trigger('click')
      await flushPromises()
      expect(page.text()).toContain(`已追加 ${count} 条关联`)
      expect(page.emitted('completed')).toHaveLength(1)
    } else {
      expect(page.find('.transfer-pages').exists()).toBe(false)
      expect(page.text()).toContain('没有待追加的关联')
      expect(button('确认追加关联').element.disabled).toBe(true)
    }
  } finally {
    page.unmount()
    await flushPromises()
    vi.unstubAllGlobals()
  }
})
