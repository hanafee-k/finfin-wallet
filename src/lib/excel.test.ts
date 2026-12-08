import { describe, expect, it } from 'vitest'
import { buildWalletExcelWorkbook, buildXlsxWorkbook } from './excel'

describe('excel xlsx generator', () => {
  it('builds a valid ZIP container starting with PK signature', () => {
    const bytes = buildXlsxWorkbook([
      {
        name: 'TestSheet',
        rows: [
          ['หัวข้อ', 'จำนวนเงิน'],
          ['ข้าว & น้ำ', 150.5],
        ],
      },
    ])

    // ZIP local file header magic bytes: P K 0x03 0x04
    expect(bytes[0]).toBe(0x50)
    expect(bytes[1]).toBe(0x4b)
    expect(bytes[2]).toBe(0x03)
    expect(bytes[3]).toBe(0x04)

    const text = new TextDecoder().decode(bytes)
    expect(text).toContain('xl/workbook.xml')
    expect(text).toContain('xl/worksheets/sheet1.xml')
    expect(text).toContain('ข้าว &amp; น้ำ')
    expect(text).toContain('<v>150.5</v>')
  })

  it('builds wallet multi-sheet workbook cleanly', () => {
    const bytes = buildWalletExcelWorkbook({
      year: 2026,
      categories: [],
      accounts: [],
      transactions: [],
      grabShifts: [],
      goals: [],
    })
    const text = new TextDecoder().decode(bytes)
    expect(text).toContain('สรุปรายปี 2569')
    expect(text).toContain('รายรับ-รายจ่าย')
    expect(text).toContain('ขับ Grab')
    expect(text).toContain('เป้าหมายการออม')
  })
})
