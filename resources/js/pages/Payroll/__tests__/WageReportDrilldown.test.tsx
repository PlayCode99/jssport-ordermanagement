import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import WageReportPage from '@/pages/Payroll/WageReport';

vi.mock('@inertiajs/react', () => ({
    Head: () => null,
    router: { get: vi.fn() },
    usePage: () => ({
        props: { auth: { user: { branch_name: 'หนองบัวลำภู' } } },
        url: '/reports/staff-wages',
    }),
}));

/**
 * Three people in one round: one paid out of two bills, one out of a single
 * bill, and one the round owes nothing — which is the shape that makes the
 * popup's job clear.
 */
const rows = [
    {
        staff_id: 1,
        name: 'สมหญิง',
        position_name: 'ช่างเย็บ',
        total_wage: 90,
        item_count: 3,
        orders: [
            {
                order_code: '01-2026-00029',
                job_name: 'ทดสอบราคา',
                qc_completed_at: '2026-12-02T15:07:00.000000Z',
                total_wage: 65,
                items: [
                    {
                        sheet_label: 'เสื้อไซต์เด็ก แขนสั้น',
                        operation_name: 'ต่อปก',
                        share_amount: 40,
                    },
                    {
                        sheet_label: 'เสื้อไซต์เด็ก แขนสั้น',
                        operation_name: 'รังดุม',
                        share_amount: 25,
                    },
                ],
            },
            {
                order_code: '01-2026-00030',
                job_name: 'ทีมน้องเชลซี',
                qc_completed_at: '2026-12-03T09:00:00.000000Z',
                total_wage: 25,
                items: [
                    {
                        sheet_label: 'เสื้อ เด็ก แขนสั้น',
                        operation_name: 'ต่อแขนสามส่วน',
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
    {
        staff_id: 3,
        name: 'สมชาย',
        position_name: null,
        total_wage: 0,
        item_count: 0,
        orders: [],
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
            months={['2026-12', '2026-11']}
            filters={{
                year: 2026,
                month: 12,
                staff_id: null,
                position_id: null,
            }}
        />,
    );

const openTheReasons = (name: string) => {
    const row = screen.getByText(name).closest('tr');

    if (row === null) {
        throw new Error(`no row for ${name}`);
    }

    fireEvent.click(within(row).getByRole('button', { name: 'ดูที่มาของยอด' }));

    return screen.getByRole('dialog');
};

describe('the month that has to be paid out', () => {
    it('lists each person and what they are owed, and no bills yet', () => {
        renderReport();

        expect(screen.getByText('สมหญิง')).toBeInTheDocument();
        expect(screen.getByText(/฿ 90\.00/)).toBeInTheDocument();
        expect(screen.getByText('3 งาน')).toBeInTheDocument();

        // The list is for counting out money. Which bill each figure came
        // from is a question asked about one person, not about everybody.
        expect(screen.queryByText('ทดสอบราคา')).toBeNull();
        expect(screen.queryByText('ต่อปก')).toBeNull();
    });

    it('sums the round under the column it sums', () => {
        renderReport();

        // The round's total is printed once, and here: under the figures it
        // sums, where a finger runs down the column and lands on it.
        const footer = screen.getByText('รวม 3 คน').closest('tfoot');

        if (footer === null) {
            throw new Error('the sum left the table');
        }

        expect(within(footer).getByText(/฿ 143\.00/)).toBeInTheDocument();
    });

    it('opens straight on the figures, with nothing stacked above them', () => {
        renderReport();

        // The breadcrumb already says which screen this is, the sentence
        // under it repeated what the columns say, and the banner repeated
        // the sum the table already carries.
        expect(screen.queryByRole('heading', { level: 1 })).toBeNull();
        expect(screen.queryByText(/นับเฉพาะบิลที่ปิดงานแล้ว/)).toBeNull();
        expect(screen.queryByText(/ต้องจ่ายรอบ/)).toBeNull();

        // The list is the first thing on the screen.
        expect(
            screen.getByRole('heading', { name: 'ค่าแรงรายคน' }),
        ).toBeInTheDocument();
    });
});

describe('asking where one person’s money came from', () => {
    it('answers in a popup headed with the person and the round', () => {
        renderReport();

        const popup = openTheReasons('สมหญิง');

        expect(within(popup).getByText('สมหญิง')).toBeInTheDocument();
        expect(
            within(popup).getByText(/ช่างเย็บ · รอบ ธันวาคม 2569/),
        ).toBeInTheDocument();
    });

    it('leads with the figure being checked, and how many bills made it', () => {
        renderReport();

        const popup = openTheReasons('สมหญิง');

        expect(within(popup).getByText('ต้องจ่ายคนนี้')).toBeInTheDocument();
        expect(within(popup).getByText(/฿ 90\.00/)).toBeInTheDocument();
        expect(within(popup).getByText(/2 บิล · 3 งาน/)).toBeInTheDocument();
    });

    it('breaks the figure into bills, each with its own total', () => {
        renderReport();

        const popup = openTheReasons('สมหญิง');

        expect(within(popup).getByText('01-2026-00029')).toBeInTheDocument();
        expect(within(popup).getByText('ทดสอบราคา')).toBeInTheDocument();
        expect(within(popup).getByText(/฿ 65\.00/)).toBeInTheDocument();

        expect(within(popup).getByText('01-2026-00030')).toBeInTheDocument();
        expect(within(popup).getByText('ทีมน้องเชลซี')).toBeInTheDocument();
    });

    it('dates each bill by the inspection that put it in this round', () => {
        renderReport();

        const popup = openTheReasons('สมหญิง');

        // The round is cut on the day ห้องตรวจสอบ passed the bill, so this is
        // the date that explains why the bill is in this month at all. The
        // day the counter sat down with the paper explains nothing.
        expect(
            within(popup).getByText(/ตรวจสอบ 02\/12\/2569/),
        ).toBeInTheDocument();
        expect(within(popup).queryByText(/ปิดงาน/)).toBeNull();
    });

    it('puts every step under the bill it was done on', () => {
        renderReport();

        const popup = openTheReasons('สมหญิง');

        const firstBill = within(popup)
            .getByText('01-2026-00029')
            .closest<HTMLDivElement>('div.overflow-hidden');

        if (firstBill === null) {
            throw new Error('the bill card is not where it was');
        }

        // 40 + 25 is the 65 printed above them: the point of the popup is
        // that the figure can be added up by eye.
        expect(within(firstBill).getByText('ต่อปก')).toBeInTheDocument();
        expect(within(firstBill).getByText(/฿ 40\.00/)).toBeInTheDocument();
        expect(within(firstBill).getByText('รังดุม')).toBeInTheDocument();
        expect(within(firstBill).getByText(/฿ 25\.00/)).toBeInTheDocument();

        expect(within(firstBill).queryByText('ต่อแขนสามส่วน')).toBeNull();
    });

    it('never shows another person’s bills', () => {
        renderReport();

        const popup = openTheReasons('สมหญิง');

        // Paying one person from another person's bill is the mistake this
        // screen exists to prevent.
        expect(within(popup).queryByText('01-2026-00031')).toBeNull();
        expect(within(popup).queryByText('ตัดผ้า')).toBeNull();
    });

    it('says plainly when the round owes a person nothing', () => {
        renderReport();

        const popup = openTheReasons('สมชาย');

        expect(
            within(popup).getByText('ไม่พบบิลของคนนี้ในรอบนี้'),
        ).toBeInTheDocument();
        expect(
            within(popup).getByText('ยังไม่ระบุตำแหน่ง', { exact: false }),
        ).toBeInTheDocument();
    });

    it('puts the popup away and leaves the list as it was', () => {
        renderReport();

        const popup = openTheReasons('สมหญิง');

        fireEvent.click(within(popup).getByRole('button', { name: 'Close' }));

        expect(screen.queryByRole('dialog')).toBeNull();
        expect(screen.getByText('สมหมาย')).toBeInTheDocument();
    });
});
