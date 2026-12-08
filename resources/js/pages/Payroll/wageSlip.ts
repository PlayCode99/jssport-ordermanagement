import { bahtText } from '@/pages/deliveryNote';

/**
 * "ใบจ่ายค่าแรง" for one person, for one month.
 *
 * It is built on the same paper as ใบส่งสินค้า — same A4 frame, same masthead,
 * same two-column close, same signature block — because the two documents are
 * read the same way: somebody is handed goods or money, checks a list of lines
 * against what they got, and signs for it. A payment document that looks like
 * an internal screenshot does not get signed with the same confidence.
 *
 * What it is NOT is the floor's ใบจ่ายค่าแรง, which prices one bill's
 * production sheets. This one answers a different question: what does this
 * person take home at the end of the month, and which work made it.
 *
 * Everything that depends on a page — how a date is written, which month is
 * being looked at — arrives already formatted, so this module depends on no
 * screen and can be read on its own.
 */

/** One step this person was paid a share of. */
export type WageSlipJob = {
    operationName: string;
    /** The production sheet the step is on, which is what tells two same-named steps apart. */
    sheetLabel: string;
    amount: number;
};

/** One bill the person's money came from. */
export type WageSlipBill = {
    orderCode: string;
    jobName: string;
    /** Already formatted, e.g. '02/12/2569'. */
    completedAtLabel: string;
    total: number;
    jobs: WageSlipJob[];
};

export type WageSlipInput = {
    staffName: string;
    positionName: string | null;
    /** The round being paid, already written out, e.g. 'ธันวาคม 2569'. */
    roundLabel: string;
    branchName: string;
    /** Already formatted, e.g. '08/12/2569'. */
    printedOnLabel: string;
    bills: WageSlipBill[];
    /** How many steps in all, as the report counts them. */
    itemCount: number;
    /** What the person is owed for the round. */
    total: number;
};

/**
 * Its own copy, as every print module here keeps: these documents are strings
 * built by hand, and a page that imports its escaper from another page is a
 * page that breaks when that one is refactored.
 */
function escapeHtml(value: string | null | undefined): string {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function money(value: number): string {
    return value.toLocaleString('th-TH', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
    });
}

function count(value: number): string {
    return value.toLocaleString('th-TH');
}

/** One row of the slip: a step, and the bill it was done on. */
type SlipLine = WageSlipJob & {
    orderCode: string;
    jobName: string;
    completedAtLabel: string;
};

/**
 * The lines in the order the money was earned, bill by bill.
 *
 * Every row carries its own bill, rather than the bill being a heading above
 * a group: the table runs onto a second page when somebody has had a busy
 * month, and a group heading left on page one turns page two into a list of
 * figures belonging to nothing.
 */
export function wageSlipLines(bills: readonly WageSlipBill[]): SlipLine[] {
    return bills.flatMap((bill) =>
        bill.jobs.map((job) => ({
            ...job,
            orderCode: bill.orderCode,
            jobName: bill.jobName,
            completedAtLabel: bill.completedAtLabel,
        })),
    );
}

export function buildWageSlipHtml(input: WageSlipInput): string {
    const lines = wageSlipLines(input.bills);
    const position = input.positionName?.trim()
        ? input.positionName
        : 'ยังไม่ระบุตำแหน่ง';

    const lineRows =
        lines.length === 0
            ? `<tr><td class="num">-</td><td class="name">ไม่มีงานที่ปิดบิลในรอบนี้</td><td class="bill dash">-</td><td class="when dash">-</td><td class="amount money">${money(0)}</td></tr>`
            : lines
                  .map(
                      (line, index) => `<tr>
                            <td class="num">${count(index + 1)}</td>
                            <td class="name">
                                <span class="step">${escapeHtml(line.operationName)}</span>
                                <span class="sheet">${escapeHtml(line.sheetLabel)}</span>
                            </td>
                            <td class="bill">
                                <span class="code">${escapeHtml(line.orderCode)}</span>
                                <span class="sheet">${escapeHtml(line.jobName)}</span>
                            </td>
                            <td class="when">${escapeHtml(line.completedAtLabel)}</td>
                            <td class="amount money">${money(line.amount)}</td>
                        </tr>`,
                  )
                  .join('');

    return `<!doctype html><html lang="th"><head><meta charset="utf-8"><title>ใบจ่ายค่าแรง ${escapeHtml(input.staffName)} ${escapeHtml(input.roundLabel)}</title><style>
            @page { size: A4 portrait; margin: 10mm 10mm 8mm; }
            * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
            html, body { margin: 0; padding: 0; }
            body {
                width: 190mm; color: #0f172a;
                font-family: 'TH Sarabun New', 'Noto Sans Thai', 'Sarabun', Arial, sans-serif;
                font-size: 14px; line-height: 1.45;
            }
            /*
             * Plain block flow, NOT the flex column with min-height:277mm
             * that ใบส่งสินค้า uses. That note is always one page, so a flex
             * column can hold its signatures down at the foot of the paper.
             * This one is as long as the month was: once the content passes
             * a page, Chrome applies that min-height to EVERY fragment of
             * the flex container and prints one table row per sheet of A4.
             * Rendered to PDF, six rows came out as eight pages.
             */
            .sheet { display: block; }
            .masthead { display: flex; align-items: flex-start; justify-content: space-between; gap: 8mm; border-bottom: 0.7mm solid #0f172a; padding-bottom: 3mm; }
            .brand { display: flex; align-items: center; gap: 4mm; }
            .brand img { width: 30mm; }
            .brand-name { font-size: 19px; font-weight: 700; letter-spacing: 0.2px; }
            .brand-line { color: #475569; font-size: 13px; }
            .doc { text-align: right; }
            .doc-title { font-size: 25px; font-weight: 700; letter-spacing: 1px; line-height: 1.1; }
            .doc-sub { color: #64748b; font-size: 12px; letter-spacing: 2px; text-transform: uppercase; }
            .doc-tags { margin-top: 1.5mm; display: flex; justify-content: flex-end; gap: 2mm; }
            .tag { border: 0.3mm solid #94a3b8; border-radius: 1mm; padding: 0.6mm 2mm; color: #475569; font-size: 11px; }
            .tag.is-original { border-color: #0f172a; color: #0f172a; font-weight: 700; }

            .parties { display: grid; grid-template-columns: minmax(0, 1fr) 72mm; gap: 6mm; margin-top: 4mm; }
            .party-label { color: #64748b; font-size: 11px; letter-spacing: 1px; text-transform: uppercase; }
            .party-name { font-size: 16px; font-weight: 700; }
            .party p { margin: 0.6mm 0 0; color: #334155; }
            .facts { display: grid; grid-template-columns: max-content minmax(0, 1fr); gap: 0.8mm 3mm; margin: 0; }
            .facts dt { margin: 0; color: #64748b; white-space: nowrap; }
            .facts dd { margin: 0; text-align: right; font-weight: 700; overflow-wrap: anywhere; }

            .items { width: 100%; margin-top: 5mm; border-collapse: collapse; }
            .items thead { display: table-header-group; }
            .items th { border-bottom: 0.5mm solid #0f172a; padding: 2mm 2.5mm; color: #0f172a; font-size: 12px; letter-spacing: 0.4px; text-align: left; }
            .items td { border-bottom: 0.2mm solid #e2e8f0; padding: 2.2mm 2.5mm; vertical-align: top; }
            .items tbody tr { break-inside: avoid; }
            .num { width: 10mm; text-align: center; }
            .bill { width: 44mm; }
            .when { width: 24mm; text-align: center; }
            .amount { width: 30mm; text-align: right; }
            .money { font-variant-numeric: tabular-nums; }
            .dash { color: #94a3b8; text-align: center; }
            /* The step on top, the sheet it is on underneath: two steps can
               share a name across sheets at different prices, and the sheet
               is the only thing that tells them apart. */
            .name .step, .bill .code { display: block; font-weight: 600; }
            .name .sheet, .bill .sheet { display: block; color: #64748b; font-size: 12px; }
            .count-row td { border-bottom: 0.5mm solid #0f172a; padding-top: 2.5mm; font-weight: 700; }

            .fill { height: 6mm; }

            /*
             * The figure, the words under it and the two signature lines
             * travel together. Rendered to PDF, a 45-row month put the
             * signatures alone on a fourth page with nothing to sign for:
             * the totals had stayed behind on page three.
             */
            .settle { break-inside: avoid; }
            .close { display: grid; grid-template-columns: minmax(0, 1fr) 78mm; gap: 6mm; margin-top: 4mm; break-inside: avoid; }
            .in-words { align-self: end; border: 0.3mm solid #cbd5e1; border-radius: 1.5mm; padding: 2.5mm 3mm; background: #f8fafc; }
            .in-words .party-label { margin-bottom: 0.8mm; }
            .in-words strong { font-size: 15px; }
            .totals { width: 100%; border-collapse: collapse; }
            .totals th { padding: 1.2mm 0; color: #475569; font-weight: 400; text-align: left; }
            .totals td { padding: 1.2mm 0; text-align: right; font-variant-numeric: tabular-nums; font-weight: 700; }
            .totals .is-payable th, .totals .is-payable td { border-top: 0.5mm solid #0f172a; padding-top: 2mm; font-size: 17px; font-weight: 700; }
            .totals .is-payable th { color: #0f172a; }

            .consent { margin-top: 4mm; border: 0.3mm dashed #94a3b8; border-radius: 1.5mm; padding: 2.5mm 3mm; color: #334155; break-inside: avoid; }
            .signatures { display: grid; grid-template-columns: 1fr 1fr; gap: 8mm; margin-top: 6mm; break-inside: avoid; }
            .sign-title { font-weight: 700; }
            .sign-line { margin-top: 14mm; border-bottom: 0.3mm dotted #0f172a; }
            .sign-caption { margin-top: 1.5mm; color: #64748b; font-size: 12px; text-align: center; }
            .foot { margin-top: 5mm; border-top: 0.2mm solid #e2e8f0; padding-top: 2mm; color: #94a3b8; font-size: 11px; display: flex; justify-content: space-between; }
        </style></head><body><main class="sheet">
            <header class="masthead">
                <div class="brand">
                    <img src="/images/logo/logo.png" alt="J.S. Sport">
                    <div>
                        <div class="brand-name">เจ.เอส.สปอร์ต</div>
                        <div class="brand-line">สาขา${escapeHtml(input.branchName || '-')}</div>
                    </div>
                </div>
                <div class="doc">
                    <div class="doc-title">ใบจ่ายค่าแรง</div>
                    <div class="doc-sub">Wage Statement</div>
                    <div class="doc-tags"><span class="tag">เอกสารภายใน</span><span class="tag is-original">ต้นฉบับ</span></div>
                </div>
            </header>

            <section class="parties">
                <div class="party">
                    <div class="party-label">ผู้รับเงิน</div>
                    <div class="party-name">${escapeHtml(input.staffName)}</div>
                    <p>${escapeHtml(position)}</p>
                    <p>ค่าแรงรอบ ${escapeHtml(input.roundLabel)}</p>
                </div>
                <dl class="facts">
                    <dt>รอบจ่าย</dt><dd>${escapeHtml(input.roundLabel)}</dd>
                    <dt>จำนวนบิล</dt><dd>${count(input.bills.length)} บิล</dd>
                    <dt>จำนวนรายการ</dt><dd>${count(input.itemCount)} งาน</dd>
                    <dt>วันที่พิมพ์</dt><dd>${escapeHtml(input.printedOnLabel)}</dd>
                </dl>
            </section>

            <table class="items">
                <thead><tr>
                    <th class="num">#</th><th>รายการงาน</th><th class="bill">บิล</th>
                    <th class="when">ตรวจสอบ</th><th class="amount">จำนวนเงิน</th>
                </tr></thead>
                <tbody>
                    ${lineRows}
                    <!-- One figure, stated here and again in the summary
                         below. A slip whose rows do not add up to the figure
                         being handed over is one the person is entitled to
                         stand at the counter and argue with. -->
                    <tr class="count-row">
                        <td colspan="3">รวม ${count(lines.length)} รายการ จาก ${count(input.bills.length)} บิล</td>
                        <td class="when"></td>
                        <td class="amount money">${money(input.total)}</td>
                    </tr>
                </tbody>
            </table>

            <div class="fill"></div>

            <div class="settle">
            <section class="close">
                <div class="in-words">
                    <div class="party-label">จำนวนเงินเป็นตัวอักษร</div>
                    <strong>(${escapeHtml(bahtText(input.total))})</strong>
                </div>
                <table class="totals">
                    <tr><th>จำนวนรายการ</th><td>${count(input.itemCount)} งาน</td></tr>
                    <tr class="is-payable"><th>ยอดที่ต้องจ่าย</th><td>${money(input.total)}</td></tr>
                </table>
            </section>

            <div class="consent">ได้รับเงินค่าแรงตามรายการข้างบนนี้ไว้ถูกต้องครบถ้วนแล้ว</div>

            <section class="signatures">
                <div>
                    <div class="sign-title">ผู้จ่ายเงิน</div>
                    <div class="sign-line"></div>
                    <div class="sign-caption">(ลงชื่อ) · วันที่ ............/............/............</div>
                </div>
                <div>
                    <div class="sign-title">ผู้รับเงิน</div>
                    <div class="sign-line"></div>
                    <div class="sign-caption">(${escapeHtml(input.staffName)}) · วันที่ ............/............/............</div>
                </div>
            </section>
            </div>

            <footer class="foot"><span>${escapeHtml(input.staffName)} · รอบ ${escapeHtml(input.roundLabel)}</span><span>เอกสารภายใน ใช้สำหรับการจ่ายค่าแรง</span></footer>
        </main></body></html>`;
}
