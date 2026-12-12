import { describe, it, expect, beforeEach, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { createTestingPinia } from '@pinia/testing'
import UploadForm from './UploadForm.vue'

const { mockToast } = vi.hoisted(() => ({
  mockToast: vi.fn()
}))

vi.mock('@/core/presentation/composables/useToast', () => ({
  useToast: () => ({ toast: mockToast })
}))

describe('UploadForm.vue', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  const mountForm = (props: Record<string, unknown> = {}) =>
    mount(UploadForm, {
      props: {
        accept: '.csv,.xlsx',
        showDryRun: true,
        ...props
      },
      global: {
        plugins: [createTestingPinia({ createSpy: vi.fn })],
        stubs: {
          'font-awesome-icon': true
        }
      }
    })

  const selectFiles = async (wrapper: ReturnType<typeof mountForm>, files: File[]) => {
    const input = wrapper.find('input[type="file"]')
    Object.defineProperty(input.element, 'files', { value: files, configurable: true })
    await input.trigger('change')
  }

  it('replaces file in single mode, clears input value, and emits FormData with dryRun and notes', async () => {
    const wrapper = mountForm({ multiple: false })
    const file1 = new File(['a'], 'jan.csv', { type: 'text/csv', lastModified: 100 })
    const file2 = new File(['b'], 'feb.xlsx', {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      lastModified: 200
    })

    await selectFiles(wrapper, [file1])
    expect(wrapper.text()).toContain('jan.csv')

    await selectFiles(wrapper, [file2])
    expect(wrapper.text()).not.toContain('jan.csv')
    expect(wrapper.text()).toContain('feb.xlsx')
    expect((wrapper.find('input[type="file"]').element as HTMLInputElement).value).toBe('')

    await wrapper.find('textarea').setValue('Batch Februari')
    await wrapper.find('#dryRunCheckGeneric').setValue(true)
    const buttons = wrapper.findAll('button')
    await buttons[buttons.length - 1].trigger('click')

    const submitted = wrapper.emitted('submit')
    expect(submitted).toBeTruthy()
    const formData = submitted![0][0] as FormData
    expect(formData.getAll('file')).toHaveLength(1)
    expect((formData.get('file') as File).name).toBe('feb.xlsx')
    expect(formData.get('dryRun')).toBe('true')
    expect(formData.get('notes')).toBe('Batch Februari')
  })

  it('appends and deduplicates files across selections and drops in multiple mode', async () => {
    const wrapper = mountForm({ multiple: true, fileFieldName: 'files' })
    const fileA = new File(['aaa'], 'batch-1.csv', { type: 'text/csv', lastModified: 1000 })
    const fileADup = new File(['aaa'], 'batch-1.csv', { type: 'text/csv', lastModified: 1000 })
    const fileB = new File(['bbb'], 'batch-2.xlsx', {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      lastModified: 2000
    })

    await selectFiles(wrapper, [fileA])
    await wrapper.find('.border-dashed').trigger('drop', {
      dataTransfer: { files: [fileADup, fileB] }
    })

    expect(wrapper.text()).toContain('batch-1.csv')
    expect(wrapper.text()).toContain('batch-2.xlsx')

    const buttons = wrapper.findAll('button')
    await buttons[buttons.length - 1].trigger('click')

    const formData = wrapper.emitted('submit')![0][0] as FormData
    const appended = formData.getAll('files') as File[]
    expect(appended).toHaveLength(2)
    expect(appended.map(f => f.name)).toEqual(['batch-1.csv', 'batch-2.xlsx'])
  })

  it('validates dropped files against accept extensions and wildcard MIME types', async () => {
    const wrapper = mountForm({ multiple: true, accept: '.csv,image/*' })
    const validCsv = new File(['1,2'], 'ok.csv', { type: 'text/csv' })
    const validPng = new File(['png'], 'pic.png', { type: 'image/png' })
    const badExe = new File(['bin'], 'virus.exe', { type: 'application/octet-stream' })

    await wrapper.find('.border-dashed').trigger('drop', {
      dataTransfer: { files: [validCsv, validPng, badExe] }
    })

    expect(mockToast).toHaveBeenCalledWith(expect.stringContaining('1 file tidak sesuai format'), 'warning')
    expect(wrapper.text()).toContain('ok.csv')
    expect(wrapper.text()).toContain('pic.png')
    expect(wrapper.text()).not.toContain('virus.exe')
  })

  it('clears queued files, notes, and dryRun via exposed reset() method', async () => {
    const wrapper = mountForm({ multiple: true })
    const file = new File(['a'], 'report.csv', { type: 'text/csv' })

    await selectFiles(wrapper, [file])
    await wrapper.find('textarea').setValue('Catatan tes')
    await wrapper.find('#dryRunCheckGeneric').setValue(true)

    const exposed = wrapper.vm as unknown as { reset: () => void }
    exposed.reset()
    await wrapper.vm.$nextTick()

    expect(wrapper.text()).not.toContain('report.csv')
    expect((wrapper.find('textarea').element as HTMLTextAreaElement).value).toBe('')
    expect(wrapper.find('#dryRunCheckGeneric').exists()).toBe(false)
  })
})
