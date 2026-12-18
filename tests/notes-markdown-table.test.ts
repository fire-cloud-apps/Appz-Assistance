import { describe, expect, it } from 'vitest'
import { escapeTablePipes } from '../src/modules/notes/domain/markdownTable'

describe('Markdown table cell pipes', () => {
  it('escapes only pipes that are not already escaped', () => {
    expect(escapeTablePipes(String.raw`ES|QL and A\|B and C\\|D`))
      .toBe(String.raw`ES\|QL and A\|B and C\\\|D`)
  })

  it('preserves backslashes unrelated to table delimiters', () => {
    expect(escapeTablePipes(String.raw`\d+\w and C:\notes`))
      .toBe(String.raw`\d+\w and C:\notes`)
  })
})
