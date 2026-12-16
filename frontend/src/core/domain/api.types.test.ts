import { describe, it, expect, vi } from 'vitest'
import { ApiError, resolveApiErrorMessage } from './api.types'

describe('ApiError & resolveApiErrorMessage', () => {
  it('preserves trimmed server message and errorCode when serverMessage is non-empty', () => {
    const err = new ApiError('  Insufficient display stock  ', 'wms.offline.picking_failed', 'ERR_STOCK')

    expect(err).toBeInstanceOf(Error)
    expect(err).toBeInstanceOf(ApiError)
    expect(err.name).toBe('ApiError')
    expect(err.hasServerMessage).toBe(true)
    expect(err.message).toBe('Insufficient display stock')
    expect(err.fallbackKey).toBe('wms.offline.picking_failed')
    expect(err.errorCode).toBe('ERR_STOCK')
  })

  it('sets hasServerMessage=false and uses fallbackKey as message when serverMessage is blank', () => {
    const emptyErr = new ApiError('', 'wms.replenishment.load_failed')
    const whitespaceErr = new ApiError('   ', 'wms.replenishment.transfer_failed')
    const defaultErr = new ApiError(undefined)

    expect(emptyErr.hasServerMessage).toBe(false)
    expect(emptyErr.message).toBe('wms.replenishment.load_failed')
    expect(emptyErr.fallbackKey).toBe('wms.replenishment.load_failed')

    expect(whitespaceErr.hasServerMessage).toBe(false)
    expect(whitespaceErr.message).toBe('wms.replenishment.transfer_failed')

    expect(defaultErr.hasServerMessage).toBe(false)
    expect(defaultErr.fallbackKey).toBe('common.operation_failed')
    expect(defaultErr.message).toBe('common.operation_failed')
  })

  it('returns server message directly from resolveApiErrorMessage when ApiError hasServerMessage', () => {
    const t = vi.fn((key: string) => `translated:${key}`)
    const err = new ApiError('Server rejected transfer', 'wms.replenishment.transfer_failed')

    expect(resolveApiErrorMessage(err, t, 'common.operation_failed')).toBe('Server rejected transfer')
    expect(t).not.toHaveBeenCalled()
  })

  it('translates ApiError.fallbackKey when ApiError has no server message', () => {
    const t = vi.fn((key: string) => `translated:${key}`)
    const err = new ApiError('', 'wms.offline.picking_failed')

    expect(resolveApiErrorMessage(err, t, 'common.operation_failed')).toBe(
      'translated:wms.offline.picking_failed'
    )
    expect(t).toHaveBeenCalledWith('wms.offline.picking_failed')
  })

  it('resolves plain Error, object with message, and non-Error unknown values safely', () => {
    const t = vi.fn((key: string) => `translated:${key}`)

    expect(resolveApiErrorMessage(new Error('  Network timeout  '), t, 'fallback.key')).toBe(
      'Network timeout'
    )
    expect(resolveApiErrorMessage(new Error('   '), t, 'fallback.key')).toBe('translated:fallback.key')
    expect(resolveApiErrorMessage({ message: ' Object error ' }, t, 'fallback.key')).toBe('Object error')
    expect(resolveApiErrorMessage({ message: '   ' }, t, 'fallback.key')).toBe('translated:fallback.key')
    expect(resolveApiErrorMessage(null, t, 'fallback.key')).toBe('translated:fallback.key')
    expect(resolveApiErrorMessage(undefined, t, 'fallback.key')).toBe('translated:fallback.key')
    expect(resolveApiErrorMessage('raw string', t, 'fallback.key')).toBe('translated:fallback.key')
  })
})
