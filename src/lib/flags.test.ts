import { describe, expect, it } from 'vitest'
import { parseLoginRequired } from './flags'

describe('parseLoginRequired', () => {
  it('비어 있으면 지금처럼 로그인을 받는다', () => {
    expect(parseLoginRequired(undefined)).toBe(true)
    expect(parseLoginRequired('')).toBe(true)
    expect(parseLoginRequired('on')).toBe(true)
    expect(parseLoginRequired('true')).toBe(true)
  })
  it('off 계열이면 로그인 없이 시작한다', () => {
    for (const v of ['off', 'OFF', ' off ', 'false', '0', 'no']) expect(parseLoginRequired(v)).toBe(false)
  })
})
