import { productionSheetPrintCss } from '@/components/domain/production/productionSheetPrintCss';

import { formatMoney, groupBySheet } from './wageTypes';
import type { WageDetail } from './wageTypes';

/**
 * The wage document, printed on the same paper as the production sheet.
 *
 * It uses that sheet's own stylesheet rather than one of its own, because
 * the floor has to recognise this as the page they already held: the same
 * frame, the same branch-coloured head, the same รายการ table. What is added
 * is what the sheet could never carry — the names that came back written in
 * the ผู้ทำ columns, and what each of them is owed.
 *
 * Only steps that were actually done appear. A step nobody did is not a line
 * on a wage document; printing it at ฿0 would invite somebody to ask why.
 */
function escapeHtml(value: string): string {
    return value
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

function formatDate(value: string | null): string {
    if (!value) {
        return '-';
    }

    const parsed = new Date(value);

    return Number.isNaN(parsed.getTime())
        ? '-'
        : parsed.toLocaleDateString('th-TH', {
              year: 'numeric',
              month: '2-digit',
              day: '2-digit',
          });
}

export function buildWagePrintHtml(
    detail: WageDetail,
    branchHeaderColor: string,
): string {
    const staffName = (id: number): string =>
        detail.staff.find((person) => person.id === id)?.name ?? `#${id}`;

    const paidSheets = groupBySheet(
        detail.items.filter(
            (item) => item.is_done && item.staff_ids.length > 0,
        ),
    );

    const grandTotal = paidSheets
        .flatMap((sheet) => sheet.items)
        .reduce((sum, item) => sum + item.total_wage, 0);

    const pages = paidSheets
        .map((sheet) => {
            const sheetTotal = sheet.items.reduce(
                (sum, item) => sum + item.total_wage,
                0,
            );

            const rows = sheet.items
                .map((item) => {
                    const share = item.total_wage / item.staff_ids.length;
                    const who = item.staff_ids
                        .map(
                            (id) =>
                                `${escapeHtml(staffName(id))} ฿${formatMoney(share)}`,
                        )
                        .join('<br>');

                    return `
                        <tr>
                            <td>${escapeHtml(item.operation_name)}${
                                item.is_manual
                                    ? ' <strong>(เพิ่มเอง)</strong>'
                                    : ''
                            }</td>
                            <td class="text-right">${formatMoney(item.unit_price)}</td>
                            <td class="text-center">${item.quantity.toLocaleString('th-TH')}</td>
                            <td>${who}</td>
                            <td class="text-right">${formatMoney(item.total_wage)}</td>
                        </tr>`;
                })
                .join('');

            return `
                <section class="p-print-page">
                    <div class="p-head">
                        <div>
                            <h2 class="p-head-title">ใบจ่ายค่าแรง</h2>
                            <div>${escapeHtml(detail.order.order_code)} · ${escapeHtml(detail.order.job_name || '-')}</div>
                            <div>ลูกค้า: ${escapeHtml(detail.order.customer_name || '-')}</div>
                        </div>
                        <div>
                            <div>สาขา: ${escapeHtml(detail.order.branch_name || '-')}</div>
                            <div>ปิดงาน: ${formatDate(detail.completed_at)}</div>
                            <div>ผู้ปิดงาน: ${escapeHtml(detail.completed_by ?? '-')}</div>
                        </div>
                    </div>

                    <div class="p-yellow-head">${escapeHtml(sheet.label)}</div>
                    <div class="p-process-wrap">
                        <table class="p-process-table">
                            <colgroup>
                                <col style="width: 34%">
                                <col style="width: 12%">
                                <col style="width: 10%">
                                <col style="width: 28%">
                                <col style="width: 16%">
                            </colgroup>
                            <thead>
                                <tr>
                                    <th>รายการ</th>
                                    <th class="text-center">ราคา/ตัว</th>
                                    <th class="text-center">จำนวน</th>
                                    <th class="text-center">ผู้ทำ</th>
                                    <th class="text-center">รวม</th>
                                </tr>
                            </thead>
                            <tbody>
                                ${rows}
                                <tr>
                                    <td colspan="4" class="text-right"><strong>รวมใบงานนี้</strong></td>
                                    <td class="text-right"><strong>${formatMoney(sheetTotal)}</strong></td>
                                </tr>
                            </tbody>
                        </table>
                    </div>

                    <div class="p-signature-row">
                        <div class="p-sign-box">ผู้จ่ายเงิน ......................................</div>
                        <div class="p-sign-box">ผู้รับเงิน ......................................</div>
                        <div class="p-sign-box">วันที่ ......................................</div>
                    </div>
                </section>`;
        })
        .join('');

    const summary = `
        <section class="p-print-page">
            <div class="p-head">
                <div>
                    <h2 class="p-head-title">สรุปค่าแรงทั้งบิล</h2>
                    <div>${escapeHtml(detail.order.order_code)} · ${escapeHtml(detail.order.job_name || '-')}</div>
                </div>
                <div><div>รวมทั้งสิ้น ฿ ${formatMoney(grandTotal)}</div></div>
            </div>
            <div class="p-process-wrap">
                <table class="p-process-table">
                    <thead>
                        <tr>
                            <th>ผู้ทำ</th>
                            <th class="text-center">จำนวนรายการ</th>
                            <th class="text-center">ยอดเงิน</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${buildPerPersonRows(detail, staffName)}
                        <tr>
                            <td colspan="2" class="text-right"><strong>รวมทั้งสิ้น</strong></td>
                            <td class="text-right"><strong>${formatMoney(grandTotal)}</strong></td>
                        </tr>
                    </tbody>
                </table>
            </div>
        </section>`;

    return `
        <html>
            <head>
                <title>ใบจ่ายค่าแรง ${escapeHtml(detail.order.order_code)}</title>
                <style>${productionSheetPrintCss({
                    scope: 'all',
                    branchHeaderColor,
                    artworkHeight: '70mm',
                })}</style>
            </head>
            <body>${pages}${summary}</body>
        </html>`;
}

/** What each person is owed across the whole bill, which is what gets paid. */
function buildPerPersonRows(
    detail: WageDetail,
    staffName: (id: number) => string,
): string {
    const totals = new Map<number, { amount: number; steps: number }>();

    for (const item of detail.items) {
        if (!item.is_done || item.staff_ids.length === 0) {
            continue;
        }

        const share = item.total_wage / item.staff_ids.length;

        for (const id of item.staff_ids) {
            const current = totals.get(id) ?? { amount: 0, steps: 0 };
            totals.set(id, {
                amount: current.amount + share,
                steps: current.steps + 1,
            });
        }
    }

    return [...totals.entries()]
        .sort((a, b) => b[1].amount - a[1].amount)
        .map(
            ([id, total]) => `
                <tr>
                    <td>${escapeHtml(staffName(id))}</td>
                    <td class="text-center">${total.steps}</td>
                    <td class="text-right">${formatMoney(total.amount)}</td>
                </tr>`,
        )
        .join('');
}
