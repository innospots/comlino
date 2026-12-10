/**
 * CSV import/export utilities.
 *
 * Escapes CSV cells, neutralizes spreadsheet formula injection, streams exports and
 * parses RFC 4180-style input. Field masking/scope filtering must be applied by the
 * caller before export.
 */
/** One CSV column: source key, header and optional formatter. */
export interface CsvColumn<T> {
  key: keyof T & string
  header: string
  /** Optional value transform; masking is applied by the caller. */
  format?: (value: unknown, row: T) => unknown
}

const FORMULA_PREFIX = /^[\s]*[=+\-@]/

/** Escape a CSV cell and neutralise spreadsheet formula injection. */
export function escapeCsv(value: unknown): string {
  if (value === null || value === undefined) return ''
  let text = value instanceof Date ? value.toISOString() : String(value)
  if (FORMULA_PREFIX.test(text)) text = `'${text}`
  if (/[",\r\n]/.test(text)) return `"${text.replaceAll('"', '""')}"`
  return text
}

/** Serialize rows to CSV with escaped headers/cells. */
export function toCsv<T extends Record<string, unknown>>(rows: ReadonlyArray<T>, columns: ReadonlyArray<CsvColumn<T>>): string {
  const header = columns.map((column) => escapeCsv(column.header)).join(',')
  const lines = rows.map((row) =>
    columns
      .map((column) => {
        const raw = column.format ? column.format(row[column.key], row) : row[column.key]
        return escapeCsv(raw)
      })
      .join(',')
  )
  return `${[header, ...lines].join('\r\n')}\r\n`
}

/** Stream CSV without buffering the whole export. */
export async function* createCsvStream<T extends Record<string, unknown>>(
  rows: AsyncIterable<T> | Iterable<T>,
  columns: ReadonlyArray<CsvColumn<T>>
): AsyncIterable<string> {
  yield `${columns.map((column) => escapeCsv(column.header)).join(',')}\r\n`
  for await (const row of rows) {
    yield `${columns
      .map((column) => {
        const raw = column.format ? column.format(row[column.key], row) : row[column.key]
        return escapeCsv(raw)
      })
      .join(',')}\r\n`
  }
}

/** Parse RFC 4180-style CSV (quoted fields, escaped quotes, CRLF). */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let quoted = false
  for (let index = 0; index < text.length; index++) {
    const char = text[index]!
    if (quoted) {
      if (char === '"') {
        if (text[index + 1] === '"') {
          field += '"'
          index++
        } else quoted = false
      } else field += char
      continue
    }
    if (char === '"') {
      quoted = true
      continue
    }
    if (char === ',') {
      row.push(field)
      field = ''
      continue
    }
    if (char === '\r') continue
    if (char === '\n') {
      row.push(field)
      rows.push(row)
      row = []
      field = ''
      continue
    }
    field += char
  }
  if (quoted) throw new Error('Unclosed quoted CSV field')
  if (field.length > 0 || row.length > 0) {
    row.push(field)
    rows.push(row)
  }
  return rows
}

/** Convert CSV rows to keyed records using the header row. */
export function csvToRecords(rows: ReadonlyArray<ReadonlyArray<string>>): Array<Record<string, string>> {
  const [header, ...body] = rows
  if (!header) return []
  if (new Set(header).size !== header.length) throw new Error('Duplicate CSV header')
  return body
    .filter((row) => row.some((cell) => cell !== ''))
    .map((row) => Object.fromEntries(header.map((key, index) => [key, row[index] ?? ''])))
}

/** Content-Disposition with RFC 5987 encoding for non-ASCII file names. */
export function contentDisposition(filename: string): string {
  const ascii = filename.replace(/[^\x20-\x7E]/g, '_').replace(/["\\]/g, '_')
  const encoded = encodeURIComponent(filename).replace(/['()*]/g, (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`)
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encoded}`
}
