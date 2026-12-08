import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { WAGE_PRINT_SENT_MESSAGE } from '@/lib/wagePrintFrame';
import WageCalculationPage from '@/pages/Payroll/WageCalculation';
import type { WageDetail, WageListRow } from '@/pages/Payroll/wageTypes';

vi.mock('@inertiajs/react', () => ({
    Head: () => null,
    router: { get: vi.fn(), reload: vi.fn() },
    usePage: () => ({ props: {}, url: '/production/wages' }),
}));

vi.mock('@/layouts/app-layout', () => ({
    default: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

const row: WageListRow = {
    order_id: 30,
    order_code: '01-2026-00030',
    job_name: 'ทีมน้องเชลซี',
    customer_name: 'ทดสอบเสื้อสามส่วน',
    branch_name: 'หนองบัวลำภู',
    qc_completed_at: '2026-11-30T08:00:00.000000Z',
    status: 'completed',
    total_wage: 36,
    completed_at: '2026-12-02T15:07:00.000000Z',
};

const detail: WageDetail = {
    order: {
        id: 30,
        order_code: '01-2026-00030',
        job_name: 'ทีมน้องเชลซี',
        customer_name: 'ทดสอบเสื้อสามส่วน',
        branch_name: 'หนองบัวลำภู',
        due_date: '2026-11-30',
    },
    status: 'completed',
    completed_at: '2026-12-02T15:07:00.000000Z',
    completed_by: 'Owner01',
    items: [
        {
            sheet_key: 'shirt_kids_short',
            sheet_label: 'เสื้อ เด็ก แขนสั้น',
            operation_name: 'ต่อแขนสามส่วน',
            unit_price: 0.2,
            quantity: 30,
            total_wage: 6,
            is_done: true,
            is_manual: false,
            staff_ids: [1, 2],
        },
    ],
    staff: [],
    revisions: [],
};

const printFrames = () => Array.from(document.querySelectorAll('iframe'));

/**
 * What the browser hands the page when the sheet reports back. Built here
 * rather than posted, because jsdom does not stamp a same-window message
 * with the page's own origin — and the origin is the thing worth checking.
 */
const sendMessage = (data: unknown, origin = window.location.origin) =>
    window.dispatchEvent(new MessageEvent('message', { data, origin }));

const openTheClosedReading = async () => {
    render(<WageCalculationPage rows={[row]} />);

    fireEvent.click(screen.getByRole('button', { name: 'ดู / แก้ไข' }));

    await screen.findByRole('button', { name: /พิมพ์ใบจ่ายค่าแรง/ });
};

describe('printing the wage document never leaves the wage screen', () => {
    beforeEach(() => {
        printFrames().forEach((frame) => frame.remove());

        vi.stubGlobal(
            'fetch',
            vi.fn(() =>
                Promise.resolve({
                    ok: true,
                    json: () => Promise.resolve(detail),
                } as Response),
            ),
        );
    });

    afterEach(() => {
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
    });

    it('fetches the sheet out of sight instead of opening anything', async () => {
        const openSpy = vi.spyOn(window, 'open').mockImplementation(() => null);

        await openTheClosedReading();

        fireEvent.click(
            screen.getByRole('button', { name: /พิมพ์ใบจ่ายค่าแรง/ }),
        );

        // Nothing pops out and nothing is navigated to: the counter is still
        // looking at คำนวนค่าแรง when the printer's box appears.
        expect(openSpy).not.toHaveBeenCalled();
        expect(window.location.pathname).toBe('/');

        const frame = printFrames()[0];

        expect(frame.getAttribute('src')).toBe(
            '/production/qc?search=01-2026-00030&print_wages=30',
        );
        expect(frame.getAttribute('aria-hidden')).toBe('true');
    });

    it('says it is working, so the button is not pressed twice', async () => {
        await openTheClosedReading();

        fireEvent.click(
            screen.getByRole('button', { name: /พิมพ์ใบจ่ายค่าแรง/ }),
        );

        const working = await screen.findByRole('button', {
            name: /กำลังเตรียมเอกสาร/,
        });

        expect(working).toBeDisabled();

        // A second press while it is working would print the bill twice.
        fireEvent.click(working);

        expect(printFrames()).toHaveLength(1);
    });

    it('frees the button once the sheet reports the paper is away', async () => {
        await openTheClosedReading();

        fireEvent.click(
            screen.getByRole('button', { name: /พิมพ์ใบจ่ายค่าแรง/ }),
        );

        await screen.findByRole('button', { name: /กำลังเตรียมเอกสาร/ });

        sendMessage({ type: WAGE_PRINT_SENT_MESSAGE });

        await waitFor(() =>
            expect(
                screen.getByRole('button', { name: /พิมพ์ใบจ่ายค่าแรง/ }),
            ).toBeEnabled(),
        );
    });

    it('ignores a message that says something else', async () => {
        await openTheClosedReading();

        fireEvent.click(
            screen.getByRole('button', { name: /พิมพ์ใบจ่ายค่าแรง/ }),
        );

        await screen.findByRole('button', { name: /กำลังเตรียมเอกสาร/ });

        sendMessage({ type: 'something-else' });

        await new Promise((resolve) => setTimeout(resolve, 60));

        expect(
            screen.getByRole('button', { name: /กำลังเตรียมเอกสาร/ }),
        ).toBeDisabled();
    });

    it('ignores the right words shouted from another site', async () => {
        await openTheClosedReading();

        fireEvent.click(
            screen.getByRole('button', { name: /พิมพ์ใบจ่ายค่าแรง/ }),
        );

        await screen.findByRole('button', { name: /กำลังเตรียมเอกสาร/ });

        sendMessage({ type: WAGE_PRINT_SENT_MESSAGE }, 'https://example.com');

        await new Promise((resolve) => setTimeout(resolve, 60));

        expect(
            screen.getByRole('button', { name: /กำลังเตรียมเอกสาร/ }),
        ).toBeDisabled();
    });
});
