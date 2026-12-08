import type {
  AccountRecord,
  CategoryRecord,
  GoalRecord,
  GrabShiftRecord,
  TransactionRecord,
} from '../db'
import {
  computeGoalProgress,
  computeGrabShift,
  computeYearlySummary,
} from './calculations'
import { formatThaiDate, toBuddhistYear } from './format'

type CellValue = string | number

export interface ExcelSheetSpec {
  name: string
  rows: CellValue[][]
}

const crcTable = (() => {
  const table = new Uint32Array(256)
  for (let i = 0; i < 256; i++) {
    let c = i
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    }
    table[i] = c >>> 0
  }
  return table
})()

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff
  for (let i = 0; i < bytes.length; i++) {
    c = crcTable[(c ^ bytes[i]) & 0xff] ^ (c >>> 8)
  }
  return (c ^ 0xffffffff) >>> 0
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

function columnLetters(colIndex: number): string {
  let n = colIndex + 1
  let result = ''
  while (n > 0) {
    const rem = (n - 1) % 26
    result = String.fromCharCode(65 + rem) + result
    n = Math.floor((n - 1) / 26)
  }
  return result
}

function buildWorksheetXml(rows: CellValue[][]): string {
  const rowXml = rows
    .map((cells, rIdx) => {
      const rNum = rIdx + 1
      const cellXml = cells
        .map((val, cIdx) => {
          const ref = `${columnLetters(cIdx)}${rNum}`
          if (typeof val === 'number' && Number.isFinite(val)) {
            return `<c r="${ref}"><v>${val}</v></c>`
          }
          return `<c r="${ref}" t="inlineStr"><is><t>${escapeXml(String(val))}</t></is></c>`
        })
        .join('')
      return `<row r="${rNum}">${cellXml}</row>`
    })
    .join('')

  return (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    `<sheetData>${rowXml}</sheetData>` +
    '</worksheet>'
  )
}

function buildStoredZip(
  entries: { name: string; content: string }[],
): Uint8Array {
  const encoder = new TextEncoder()
  const localParts: Uint8Array[] = []
  const centralParts: Uint8Array[] = []
  let offset = 0

  for (const entry of entries) {
    const nameBytes = encoder.encode(entry.name)
    const dataBytes = encoder.encode(entry.content)
    const crc = crc32(dataBytes)

    const localHeader = new Uint8Array(30 + nameBytes.length)
    const lv = new DataView(localHeader.buffer)
    lv.setUint32(0, 0x04034b50, true) // Local file header signature
    lv.setUint16(4, 20, true) // Version needed
    lv.setUint16(6, 0x0800, true) // UTF-8 filename flag
    lv.setUint16(8, 0, true) // Compression method: STORE
    lv.setUint16(10, 0, true)
    lv.setUint16(12, 0, true)
    lv.setUint32(14, crc, true)
    lv.setUint32(18, dataBytes.length, true)
    lv.setUint32(22, dataBytes.length, true)
    lv.setUint16(26, nameBytes.length, true)
    lv.setUint16(28, 0, true)
    localHeader.set(nameBytes, 30)

    localParts.push(localHeader, dataBytes)

    const centralHeader = new Uint8Array(46 + nameBytes.length)
    const cv = new DataView(centralHeader.buffer)
    cv.setUint32(0, 0x02014b50, true) // Central directory header signature
    cv.setUint16(4, 20, true)
    cv.setUint16(6, 20, true)
    cv.setUint16(8, 0x0800, true)
    cv.setUint16(10, 0, true)
    cv.setUint16(12, 0, true)
    cv.setUint16(14, 0, true)
    cv.setUint32(16, crc, true)
    cv.setUint32(20, dataBytes.length, true)
    cv.setUint32(24, dataBytes.length, true)
    cv.setUint16(28, nameBytes.length, true)
    cv.setUint16(30, 0, true)
    cv.setUint16(32, 0, true)
    cv.setUint16(34, 0, true)
    cv.setUint16(36, 0, true)
    cv.setUint32(38, 0, true)
    cv.setUint32(42, offset, true)
    centralHeader.set(nameBytes, 46)

    centralParts.push(centralHeader)
    offset += localHeader.length + dataBytes.length
  }

  const centralSize = centralParts.reduce((s, p) => s + p.length, 0)
  const eocd = new Uint8Array(22)
  const ev = new DataView(eocd.buffer)
  ev.setUint32(0, 0x06054b50, true)
  ev.setUint16(4, 0, true)
  ev.setUint16(6, 0, true)
  ev.setUint16(8, entries.length, true)
  ev.setUint16(10, entries.length, true)
  ev.setUint32(12, centralSize, true)
  ev.setUint32(16, offset, true)
  ev.setUint16(20, 0, true)

  const totalLength = offset + centralSize + eocd.length
  const out = new Uint8Array(totalLength)
  let pos = 0
  for (const part of localParts) {
    out.set(part, pos)
    pos += part.length
  }
  for (const part of centralParts) {
    out.set(part, pos)
    pos += part.length
  }
  out.set(eocd, pos)
  return out
}

/** Generate a genuine multi-sheet .xlsx workbook as Uint8Array. */
export function buildXlsxWorkbook(sheets: ExcelSheetSpec[]): Uint8Array {
  const safeSheets = sheets.map((s, idx) => ({
    name: s.name.replace(/[\\/*?:[\]]/g, '').slice(0, 31) || `Sheet${idx + 1}`,
    rows: s.rows,
  }))

  const contentTypes =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
    '<Default Extension="xml" ContentType="application/xml"/>' +
    '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
    safeSheets
      .map(
        (_, idx) =>
          `<Override PartName="/xl/worksheets/sheet${idx + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`,
      )
      .join('') +
    '</Types>'

  const rootRels =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
    '</Relationships>'

  const workbookXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
    '<sheets>' +
    safeSheets
      .map(
        (s, idx) =>
          `<sheet name="${escapeXml(s.name)}" sheetId="${idx + 1}" r:id="rId${idx + 1}"/>`,
      )
      .join('') +
    '</sheets>' +
    '</workbook>'

  const workbookRels =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    safeSheets
      .map(
        (_, idx) =>
          `<Relationship Id="rId${idx + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${idx + 1}.xml"/>`,
      )
      .join('') +
    '</Relationships>'

  const zipEntries: { name: string; content: string }[] = [
    { name: '[Content_Types].xml', content: contentTypes },
    { name: '_rels/.rels', content: rootRels },
    { name: 'xl/workbook.xml', content: workbookXml },
    { name: 'xl/_rels/workbook.xml.rels', content: workbookRels },
    ...safeSheets.map((s, idx) => ({
      name: `xl/worksheets/sheet${idx + 1}.xml`,
      content: buildWorksheetXml(s.rows),
    })),
  ]

  return buildStoredZip(zipEntries)
}

export function buildWalletExcelWorkbook(params: {
  year: number
  categories: readonly CategoryRecord[]
  accounts: readonly AccountRecord[]
  transactions: readonly TransactionRecord[]
  grabShifts: readonly GrabShiftRecord[]
  goals: readonly GoalRecord[]
}): Uint8Array {
  const { year, categories, accounts, transactions, grabShifts, goals } = params
  const yearly = computeYearlySummary(year, transactions, grabShifts)
  const catMap = new Map(categories.map((c) => [c.id, c.name]))
  const accMap = new Map(accounts.map((a) => [a.id, a.name]))

  const yearlyRows: CellValue[][] = [
    [
      `สรุปรายปี พ.ศ. ${toBuddhistYear(year)} (${year})`,
      'รายรับทั่วไป',
      'รายได้ Grab',
      'รายรับรวม',
      'รายจ่ายทั่วไป',
      'ค่าใช้จ่าย Grab',
      'รายจ่ายรวม',
      'เงินเหลือสุทธิ',
    ],
    ...yearly.months.map((m) => [
      m.shortLabel,
      m.txIncome,
      m.grabIncome,
      m.totalIncome,
      m.txExpense,
      m.grabCost,
      m.totalExpense,
      m.balance,
    ]),
    [
      'รวมทั้งปี',
      yearly.totalIncome - yearly.grabGrossIncome,
      yearly.grabGrossIncome,
      yearly.totalIncome,
      yearly.totalExpense - yearly.grabCostExpense,
      yearly.grabCostExpense,
      yearly.totalExpense,
      yearly.totalBalance,
    ],
  ]

  const yearPrefix = `${year}-`
  const txRows: CellValue[][] = [
    ['วันที่', 'วันที่ (พ.ศ.)', 'ประเภท', 'หมวดหมู่', 'บัญชี', 'จำนวนเงิน', 'โน้ต'],
    ...transactions
      .filter((t) => !t.deleted && t.date.startsWith(yearPrefix))
      .sort((a, b) => b.date.localeCompare(a.date))
      .map((t) => [
        t.date,
        formatThaiDate(t.date),
        t.type === 'income' ? 'รายรับ' : 'รายจ่าย',
        catMap.get(t.category_id) ?? 'ไม่ระบุหมวด',
        t.account_id ? (accMap.get(t.account_id) ?? 'ไม่ระบุบัญชี') : '-',
        t.amount,
        t.note,
      ]),
  ]

  const grabRows: CellValue[][] = [
    [
      'วันที่',
      'ค่ารอบ',
      'ทิป',
      'โบนัส',
      'รับรวม',
      'ค่าน้ำมัน',
      'ค่าใช้จ่ายอื่น',
      'สุทธิ',
      'จำนวนเที่ยว',
      'ชั่วโมง',
      'โน้ต',
    ],
    ...grabShifts
      .filter((g) => !g.deleted && g.date.startsWith(yearPrefix))
      .sort((a, b) => b.date.localeCompare(a.date))
      .map((g) => {
        const calc = computeGrabShift(g)
        return [
          g.date,
          g.fare,
          g.tip,
          g.bonus,
          calc.grossIncome,
          g.fuel_cost,
          g.other_cost,
          calc.netIncome,
          g.trips,
          g.hours,
          g.note,
        ]
      }),
  ]

  const goalRows: CellValue[][] = [
    ['ชื่อเป้าหมาย', 'ออมแล้ว', 'เป้าหมาย', 'คงเหลือ', 'ความคืบหน้า (%)', 'กำหนดส่ง'],
    ...goals
      .filter((g) => !g.deleted)
      .map((g) => {
        const prog = computeGoalProgress(g)
        return [
          g.name,
          g.saved_amount,
          g.target_amount,
          prog.remaining,
          prog.percent,
          g.deadline ? formatThaiDate(g.deadline) : '-',
        ]
      }),
  ]

  return buildXlsxWorkbook([
    { name: `สรุปรายปี ${toBuddhistYear(year)}`, rows: yearlyRows },
    { name: 'รายรับ-รายจ่าย', rows: txRows },
    { name: 'ขับ Grab', rows: grabRows },
    { name: 'เป้าหมายการออม', rows: goalRows },
  ])
}
