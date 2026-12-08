import { describe, expect, it } from 'vitest';

import { buildWageSlipHtml, wageSlipLines } from '@/pages/Payroll/wageSlip';
import type { WageSlipInput } from '@/pages/Payroll/wageSlip';

const slip = (overrides: Partial<WageSlipInput> = {}): WageSlipInput => ({
    staffName: 'สมหญิง',
    positionName: 'ช่างเย็บ',
    roundLabel: 'ธันวาคม 2569',
    branchName: 'หนองบัวลำภู',
    printedOnLabel: '08/12/2569',
    itemCount: 3,
    total: 90,
    bills: [
        {
            orderCode: '01-2026-00029',
            jobName: 'ทดสอบราคา',
            completedAtLabel: '02/12/2569',
            total: 65,
            jobs: [
                {
                    operationName: 'ต่อปก',
                    sheetLabel: 'เสื้อไซต์เด็ก แขนสั้น',
                    amount: 40,
                },
                {
                    operationName: 'รังดุม',
                    sheetLabel: 'เสื้อไซต์เด็ก แขนสั้น',
                    amount: 25,
                },
            ],
        },
        {
            orderCode: '01-2026-00030',
            jobName: 'ทีมน้องเชลซี',
            completedAtLabel: '03/12/2569',
            total: 25,
            jobs: [
                {
                    operationName: 'ต่อแขนสามส่วน',
                    sheetLabel: 'เสื้อ เด็ก แขนสั้น',
                    amount: 25,
                },
            ],
        },
    ],
    ...overrides,
});

/** The sheet as a reader sees it: tags gone, runs of spaces closed up. */
const asRead = (html: string): string =>
    html
        .replace(/<[^>]+>/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();

describe('the wage slip a person signs for', () => {
    it('is headed as a wage statement, on the shop’s own paper', () => {
        const text = asRead(buildWageSlipHtml(slip()));

        expect(text).toContain('ใบจ่ายค่าแรง');
        expect(text).toContain('Wage Statement');
        expect(text).toContain('เจ.เอส.สปอร์ต');
        expect(text).toContain('สาขาหนองบัวลำภู');
    });

    it('heads the date column with the inspection, not the reading', () => {
        const text = asRead(buildWageSlipHtml(slip()));

        // Each line's date is the day ห้องตรวจสอบ passed that bill, which is
        // why the bill is in this round at all. Calling the column ปิดงาน
        // would name a different day and explain nothing.
        expect(text).toContain('ตรวจสอบ');
        expect(text).not.toContain('ปิดงาน');
        expect(text).toContain('02/12/2569');
    });

    it('names who is being paid, for which round', () => {
        const text = asRead(buildWageSlipHtml(slip()));

        expect(text).toContain('ผู้รับเงิน');
        expect(text).toContain('สมหญิง');
        expect(text).toContain('ช่างเย็บ');
        expect(text).toContain('ค่าแรงรอบ ธันวาคม 2569');
        expect(text).toContain('วันที่พิมพ์');
        expect(text).toContain('08/12/2569');
    });

    it('prints A4 portrait, like every other document the shop hands over', () => {
        const html = buildWageSlipHtml(slip());

        expect(html).toContain('@page { size: A4 portrait;');
    });

    it('does not hold the sheet to one page’s height', () => {
        const html = buildWageSlipHtml(slip());

        // ใบส่งสินค้า is a flex column held to 277mm, which is what puts its
        // signatures at the foot of the paper. Copied here it was a defect:
        // a month that runs past one page gets that height applied to every
        // fragment, and six rows printed as eight sheets of A4. Proven by
        // rendering to PDF; the DOM says nothing about it.
        expect(html).toContain('.sheet { display: block; }');
        expect(html).not.toMatch(/\.sheet\s*\{[^}]*min-height/);
    });

    it('keeps the figure, the words and the signatures on one page', () => {
        const html = buildWageSlipHtml(slip());

        // Signatures that land on a page of their own are signatures given
        // for an amount that is not on the paper being signed.
        expect(html).toContain('.settle { break-inside: avoid; }');

        const settle = html.slice(html.indexOf('<div class="settle">'));

        expect(settle.indexOf('ยอดที่ต้องจ่าย')).toBeGreaterThan(-1);
        expect(settle.indexOf('ผู้รับเงิน')).toBeGreaterThan(
            settle.indexOf('ยอดที่ต้องจ่าย'),
        );
        expect(settle.indexOf('</div>\n\n            <footer')).toBeGreaterThan(
            settle.indexOf('ผู้รับเงิน'),
        );
    });

    it('repeats the column headings on every page it runs to', () => {
        const html = buildWageSlipHtml(slip());

        // A second page of figures under no headings is a page of numbers
        // nobody can read.
        expect(html).toContain('.items thead { display: table-header-group; }');
    });

    it('lists every step, numbered, in the order the bills earned it', () => {
        const text = asRead(buildWageSlipHtml(slip()));

        const order = ['ต่อปก', 'รังดุม', 'ต่อแขนสามส่วน'].map((step) =>
            text.indexOf(step),
        );

        expect(order.every((at) => at > -1)).toBe(true);
        expect(order).toEqual([...order].sort((a, b) => a - b));
    });

    it('carries the bill on every row, not as a heading above a group', () => {
        // The table runs onto a second page for a busy month. A heading left
        // behind on page one turns page two into figures belonging to nothing.
        const lines = wageSlipLines(slip().bills);

        expect(lines).toHaveLength(3);
        expect(lines.map((line) => line.orderCode)).toEqual([
            '01-2026-00029',
            '01-2026-00029',
            '01-2026-00030',
        ]);
    });

    it('keeps the sheet beside the step, which is what tells two apart', () => {
        const sameName = slip({
            itemCount: 2,
            total: 60,
            bills: [
                {
                    orderCode: '01-2026-00029',
                    jobName: 'ทดสอบราคา',
                    completedAtLabel: '02/12/2569',
                    total: 60,
                    jobs: [
                        {
                            operationName: 'กลับปก+ทับปกบน',
                            sheetLabel: 'เสื้อไซต์เด็ก แขนสั้น',
                            amount: 25,
                        },
                        {
                            operationName: 'กลับปก+ทับปกบน',
                            sheetLabel: 'เสื้อไซต์ผู้ใหญ่ แขนสั้น',
                            amount: 35,
                        },
                    ],
                },
            ],
        });

        const text = asRead(buildWageSlipHtml(sameName));

        expect(text).toContain('เสื้อไซต์เด็ก แขนสั้น');
        expect(text).toContain('เสื้อไซต์ผู้ใหญ่ แขนสั้น');
    });

    it('states the figure being handed over, and what adds up to it', () => {
        const text = asRead(buildWageSlipHtml(slip()));

        expect(text).toContain('รวม 3 รายการ จาก 2 บิล');
        expect(text).toContain('ยอดที่ต้องจ่าย');
        expect(text).toContain('90.00');
    });

    it('writes the amount out in Thai, so it cannot be altered after signing', () => {
        const text = asRead(buildWageSlipHtml(slip({ total: 1250.5 })));

        expect(text).toContain('จำนวนเงินเป็นตัวอักษร');
        expect(text).toContain('หนึ่งพันสองร้อยห้าสิบบาทห้าสิบสตางค์');
    });

    it('leaves both signatures to be made by hand', () => {
        const text = asRead(buildWageSlipHtml(slip()));

        expect(text).toContain('ได้รับเงินค่าแรงตามรายการข้างบนนี้');
        expect(text).toContain('ผู้จ่ายเงิน');
        expect(text).toContain('ผู้รับเงิน');
        // The receiving line is named, so a slip cannot be signed by whoever
        // happens to be standing there.
        expect(text).toContain('(สมหญิง)');
    });

    it('says so plainly when the round owes the person nothing', () => {
        const text = asRead(
            buildWageSlipHtml(slip({ bills: [], itemCount: 0, total: 0 })),
        );

        expect(text).toContain('ไม่มีงานที่ปิดบิลในรอบนี้');
        expect(text).toContain('รวม 0 รายการ จาก 0 บิล');
        expect(text).toContain('ศูนย์บาทถ้วน');
    });

    it('fills in a position the staff record never got', () => {
        const text = asRead(buildWageSlipHtml(slip({ positionName: null })));

        expect(text).toContain('ยังไม่ระบุตำแหน่ง');
    });

    it('escapes a name that would otherwise rewrite the document', () => {
        const html = buildWageSlipHtml(
            slip({ staffName: '<script>alert(1)</script>' }),
        );

        expect(html).not.toContain('<script>');
        expect(html).toContain('&lt;script&gt;');
    });
});
