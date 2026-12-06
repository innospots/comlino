import { describe, expect, it } from 'vitest'
import {
  contentDisposition,
  csvToRecords,
  escapeCsv,
  parseCsv,
  toCsv
} from '@comlino/service'

describe('CSV transfer helpers', () => {
  it('escapes CSV values and neutralizes formulas', () => {
    expect(escapeCsv('hello, "world"')).toBe('"hello, ""world"""')
    expect(escapeCsv('  =SUM(A1:A2)')).toBe("'  =SUM(A1:A2)")
    expect(
      toCsv([{ name: 'Acme', count: 2 }], [
        { key: 'name', header: 'Name' },
        { key: 'count', header: 'Count' }
      ])
    ).toBe('Name,Count\r\nAcme,2\r\n')
  })

  it('parses quoted fields and rejects malformed CSV', () => {
    expect(parseCsv('name,note\r\nAcme,"a,b"\r\n')).toEqual([
      ['name', 'note'],
      ['Acme', 'a,b']
    ])
    expect(() => parseCsv('name\n"unterminated')).toThrow(/Unclosed/)
    expect(() => csvToRecords([['name', 'name'], ['a', 'b']])).toThrow(/Duplicate/)
  })

  it('encodes non-ASCII attachment names safely', () => {
    const header = contentDisposition('客户 "report".txt')
    expect(header).toMatch(/^attachment;/)
    expect(header).toContain("filename*=UTF-8''")
    expect(header).not.toContain('\n')
  })
})
