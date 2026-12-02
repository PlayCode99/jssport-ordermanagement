import { describe, expect, it } from 'vitest';

import { buildWagePrintHtml } from '../wagePrint';
import type { WageDetail, WageItem } from '../wageTypes';

/**
 * The wage document is what somebody is paid against, so what it must never
 * do is disagree with the screen it was printed from: a step nobody did is
 * not a line on it, a step with no name against it pays nothing and so is
 * not a line either, and the shares have to add back up to the total.
 */
const item = (over: Partial<WageItem> = {}): WageItem => ({
    sheet_key: 'shirt_adults_short',
    sheet_label: 'เสื้อไซต์ผู้ใหญ่ แขนสั้น',
    operation_name: 'ตัด',
    unit_price: 6,
    quantity: 10,
    total_wage: 60,
    is_done: true,
    is_manual: false,
    staff_ids: [1],
    ...over,
});

const detail = (items: WageItem[]): WageDetail => ({
    order: {
        id: 1,
        order_code: '01-2026-00029',
        job_name: 'งานทดสอบ',
        customer_name: 'ลูกค้าทดสอบ',
        branch_name: 'สาขาทดสอบ',
        due_date: null,
    },
    status: 'completed',
    completed_at: '2026-12-02T10:00:00+07:00',
    completed_by: 'Owner01',
    items,
    staff: [
        { id: 1, name: 'สมชาย', position_name: 'ช่างตัด', is_active: true },
        { id: 2, name: 'สมหญิง', position_name: 'ช่างเย็บ', is_active: true },
    ],
    revisions: [],
});

describe('the wage document', () => {
    it('prints the bill, the sheet and who did the work', () => {
        const html = buildWagePrintHtml(detail([item()]), '#1e3a8a');

        expect(html).toContain('ใบจ่ายค่าแรง');
        expect(html).toContain('01-2026-00029');
        expect(html).toContain('เสื้อไซต์ผู้ใหญ่ แขนสั้น');
        expect(html).toContain('สมชาย');
    });

    it('is printed on the production sheet own stylesheet', () => {
        const html = buildWagePrintHtml(detail([item()]), '#1e3a8a');

        // The floor has to recognise it as the page they already held, so it
        // carries the sheet's frame, head and table classes — not a second
        // stylesheet that would drift from the first.
        expect(html).toContain('p-print-page');
        expect(html).toContain('p-head');
        expect(html).toContain('p-process-table');
        expect(html).toContain('#1e3a8a');
    });

    it('leaves out a step nobody did', () => {
        const html = buildWagePrintHtml(
            detail([item(), item({ operation_name: 'เย็บ', is_done: false })]),
            '#1e3a8a',
        );

        expect(html).toContain('ตัด');
        expect(html).not.toContain('เย็บ');
    });

    it('leaves out a step with nobody named against it', () => {
        const html = buildWagePrintHtml(
            detail([item(), item({ operation_name: 'รังดุม', staff_ids: [] })]),
            '#1e3a8a',
        );

        // It pays nothing, so printing it would only invite the question of
        // why somebody is owed nothing for it.
        expect(html).not.toContain('รังดุม');
    });

    it('splits a shared step and still adds up to the whole', () => {
        const html = buildWagePrintHtml(
            detail([item({ staff_ids: [1, 2] })]),
            '#1e3a8a',
        );

        expect(html).toContain('สมชาย ฿30.00');
        expect(html).toContain('สมหญิง ฿30.00');
        // The per-person summary is what the money is actually handed over
        // against, so it has to come to the same figure.
        expect(html).toContain('รวมทั้งสิ้น');
        expect(html).toContain('60.00');
    });

    it('says when a rate was typed in rather than taken from the card', () => {
        const html = buildWagePrintHtml(
            detail([item({ operation_name: 'แก้ไขตะเข็บ', is_manual: true })]),
            '#1e3a8a',
        );

        expect(html).toContain('(เพิ่มเอง)');
    });

    it('escapes a name that would otherwise break the page', () => {
        const html = buildWagePrintHtml(
            detail([item({ operation_name: '<script>x</script>' })]),
            '#1e3a8a',
        );

        expect(html).not.toContain('<script>x</script>');
        expect(html).toContain('&lt;script&gt;');
    });
});
