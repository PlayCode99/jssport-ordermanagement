import {
    fireEvent,
    render,
    screen,
    waitFor,
    within,
} from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { PRINT_FRAME_ID } from '@/lib/printHtmlFrame';
import WageReportPage from '@/pages/Payroll/WageReport';

vi.mock('@inertiajs/react', () => ({
    Head: () => null,
    router: { get: vi.fn() },
    usePage: () => ({
        props: { auth: { user: { branch_name: 'หนองบัวลำภู' } } },
        url: '/reports/staff-wages',
    }),
}));

const rows = [
    {
        staff_id: 1,
        name: 'สมหญิง',
        position_name: 'ช่างเย็บ',
        total_wage: 90,
        item_count: 2,
        orders: [
            {
                order_code: '01-2026-00029',
                job_name: 'ทดสอบราคา',
                qc_completed_at: '2026-12-02T15:07:00.000000Z',
                total_wage: 90,
                items: [
                    {
                        sheet_label: 'เสื้อไซต์เด็ก แขนสั้น',
                        operation_name: 'ต่อปก',
                        share_amount: 65,
                    },
                    {
                        sheet_label: 'เสื้อไซต์เด็ก แขนสั้น',
                        operation_name: 'รังดุม',
                        share_amount: 25,
                    },
                ],
            },
        ],
    },
    {
        staff_id: 2,
        name: 'สมหมาย',
        position_name: 'ช่างตัด',
        total_wage: 53,
        item_count: 1,
        orders: [
            {
                order_code: '01-2026-00031',
                job_name: 'ชุดทีม',
                qc_completed_at: '2026-12-04T09:00:00.000000Z',
                total_wage: 53,
                items: [
                    {
                        sheet_label: 'กางเกง ผู้ใหญ่ ขายาว',
                        operation_name: 'ตัดผ้า',
                        share_amount: 53,
                    },
                ],
            },
        ],
    },
];

const renderReport = () =>
    render(
        <WageReportPage
            rows={rows}
            grand_total={143}
            staff={rows.map(({ staff_id, name, position_name }) => ({
                id: staff_id,
                name,
                position_id: position_name === 'ช่างเย็บ' ? 1 : 2,
                position_name,
            }))}
            positions={[
                { id: 1, name: 'ช่างเย็บ' },
                { id: 2, name: 'ช่างตัด' },
            ]}
            months={['2026-12']}
            filters={{
                year: 2026,
                month: 12,
                staff_id: null,
                position_id: null,
            }}
        />,
    );

const printFrames = () => Array.from(document.querySelectorAll('iframe'));

/**
 * jsdom has no printer and no font set, so every frame the page makes gets a
 * print it only reports having been asked for.
 */
const printed: string[] = [];

const stubFrameWindow = () => {
    const realAppend = document.body.appendChild.bind(document.body);

    vi.spyOn(document.body, 'appendChild').mockImplementation((node) => {
        const appended = realAppend(node);

        if (node instanceof HTMLIFrameElement) {
            const frameWindow = node.contentWindow;

            if (frameWindow !== null) {
                Object.defineProperty(frameWindow.document, 'fonts', {
                    configurable: true,
                    value: { ready: Promise.resolve() },
                });
                frameWindow.print = () => {
                    // A frame taken out of the page between tests still has
                    // its picture timer running. That is a leftover, not a
                    // print, and counting it would make the next test lie.
                    if (!node.isConnected) {
                        return;
                    }

                    printed.push(frameWindow.document.body.textContent ?? '');
                };
                frameWindow.focus = () => {};
            }
        }

        return appended;
    });
};

const openTheReasons = (name: string) => {
    const row = screen.getByText(name).closest('tr');

    if (row === null) {
        throw new Error(`no row for ${name}`);
    }

    fireEvent.click(within(row).getByRole('button', { name: 'ดูที่มาของยอด' }));

    return screen.getByRole('dialog');
};

const slipOnPaper = () =>
    document.getElementById(PRINT_FRAME_ID) as HTMLIFrameElement | null;

describe('printing one person’s wage slip from the popup', () => {
    beforeEach(() => {
        printed.length = 0;
        // The frame is deliberately left in the page, so each test starts
        // from a page holding none of the last one's.
        printFrames().forEach((frame) => frame.remove());
        stubFrameWindow();
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('offers the slip beside the figure it is for', () => {
        renderReport();

        const popup = openTheReasons('สมหญิง');

        expect(
            within(popup).getByRole('button', { name: /พิมพ์ใบจ่ายค่าแรง/ }),
        ).toBeEnabled();
    });

    it('puts the paper together without leaving the report', () => {
        const openSpy = vi.spyOn(window, 'open').mockImplementation(() => null);

        renderReport();

        const popup = openTheReasons('สมหญิง');

        fireEvent.click(
            within(popup).getByRole('button', { name: /พิมพ์ใบจ่ายค่าแรง/ }),
        );

        // Nothing pops out and nothing is navigated to: the person counting
        // money is still looking at the report when the printer's box opens.
        expect(openSpy).not.toHaveBeenCalled();

        const frame = slipOnPaper();

        expect(frame).not.toBeNull();
        expect(frame?.getAttribute('aria-hidden')).toBe('true');
        expect(frame?.style.left).toBe('-10000px');
    });

    it('prints the slip of the person whose figure is open, and only theirs', () => {
        renderReport();

        const popup = openTheReasons('สมหญิง');

        fireEvent.click(
            within(popup).getByRole('button', { name: /พิมพ์ใบจ่ายค่าแรง/ }),
        );

        const paper = slipOnPaper()?.contentDocument?.body.textContent ?? '';

        expect(paper).toContain('สมหญิง');
        expect(paper).toContain('ต่อปก');
        expect(paper).toContain('รังดุม');
        expect(paper).toContain('90.00');
        expect(paper).toContain('หนองบัวลำภู');
        expect(paper).toContain('ธันวาคม 2569');

        // Paying one person off another's slip is the mistake this document
        // would make permanent, on paper, signed.
        expect(paper).not.toContain('สมหมาย');
        expect(paper).not.toContain('ตัดผ้า');
    });

    it('says it is working, so the slip is not printed twice', () => {
        renderReport();

        const popup = openTheReasons('สมหญิง');

        fireEvent.click(
            within(popup).getByRole('button', { name: /พิมพ์ใบจ่ายค่าแรง/ }),
        );

        const working = within(popup).getByRole('button', {
            name: /กำลังเตรียมเอกสาร/,
        });

        expect(working).toBeDisabled();

        fireEvent.click(working);

        expect(printFrames()).toHaveLength(1);
    });

    it('sends it to the printer once the logo has had its chance to arrive', async () => {
        renderReport();

        const popup = openTheReasons('สมหญิง');

        fireEvent.click(
            within(popup).getByRole('button', { name: /พิมพ์ใบจ่ายค่าแรง/ }),
        );

        // The sheet holds back for its logo, which never arrives here, so the
        // paper goes out on the giving-up timer rather than at once.
        await waitFor(() => expect(printed).toHaveLength(1), { timeout: 4000 });

        expect(printed[0]).toContain('ใบจ่ายค่าแรง');
        expect(printed[0]).toContain('สมหญิง');

        // And the button comes back, so the slip can be reprinted.
        await waitFor(() =>
            expect(
                within(popup).getByRole('button', {
                    name: /พิมพ์ใบจ่ายค่าแรง/,
                }),
            ).toBeEnabled(),
        );
    });

    it('keeps one frame however many slips are printed', async () => {
        renderReport();

        fireEvent.click(
            within(openTheReasons('สมหญิง')).getByRole('button', {
                name: /พิมพ์ใบจ่ายค่าแรง/,
            }),
        );

        await waitFor(() => expect(printed).toHaveLength(1), { timeout: 4000 });

        fireEvent.keyDown(document, { key: 'Escape' });

        fireEvent.click(
            within(openTheReasons('สมหมาย')).getByRole('button', {
                name: /พิมพ์ใบจ่ายค่าแรง/,
            }),
        );

        expect(printFrames()).toHaveLength(1);
        expect(
            slipOnPaper()?.contentDocument?.body.textContent ?? '',
        ).toContain('สมหมาย');
    });
});
