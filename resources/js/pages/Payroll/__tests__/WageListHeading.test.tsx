import { render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import WageCalculationPage from '@/pages/Payroll/WageCalculation';
import type { WageListRow } from '@/pages/Payroll/wageTypes';

vi.mock('@inertiajs/react', () => ({
    Head: () => null,
    router: { get: vi.fn(), reload: vi.fn() },
    usePage: () => ({ props: {}, url: '/production/wages' }),
}));

vi.mock('@/layouts/app-layout', () => ({
    default: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

const bill = (orderId: number, status: WageListRow['status']): WageListRow => ({
    order_id: orderId,
    order_code: `01-2026-000${orderId}`,
    job_name: 'ทีมน้องเชลซี',
    customer_name: 'ลูกค้า UAT',
    branch_name: 'หนองบัวลำภู',
    qc_completed_at: '2026-11-30T08:00:00.000000Z',
    status,
    total_wage: status === 'completed' ? 36 : 0,
    completed_at: status === 'completed' ? '2026-12-02T15:07:00.000000Z' : null,
});

describe('the top of คำนวนค่าแรง', () => {
    it('opens straight on the bills, with no title block to scroll past', () => {
        render(<WageCalculationPage rows={[bill(29, 'completed')]} />);

        // The breadcrumb already says which screen this is. A heading
        // repeating it only pushed the bills down the page.
        expect(screen.queryByRole('heading', { level: 1 })).toBeNull();
        expect(screen.queryByText(/ไล่ตามใบงานกระดาษทีละบรรทัด/)).toBeNull();
    });

    it('dates each bill by the day ห้องตรวจสอบ passed it', () => {
        render(<WageCalculationPage rows={[bill(29, 'completed')]} />);

        const column = screen.getByRole('columnheader', {
            name: 'วันที่ตรวจสอบ',
        });

        // The counter is reading off finished work, so the date that matters
        // is the day it was finished — not the day it was promised to the
        // customer, which may be weeks either side of it. This is also the
        // date the wage round is cut on, so the two screens agree.
        expect(column).toBeInTheDocument();
        expect(
            screen.queryByRole('columnheader', { name: 'ส่งงาน' }),
        ).toBeNull();
        expect(screen.getByText('30/11/2569')).toBeInTheDocument();
    });

    it('still says how many bills are waiting, next to the list itself', () => {
        render(
            <WageCalculationPage
                rows={[
                    bill(29, 'completed'),
                    bill(30, 'pending'),
                    bill(31, 'pending'),
                ]}
            />,
        );

        const heading = screen.getByRole('heading', { name: 'รายการบิล' });
        const header = heading.parentElement;

        if (header === null) {
            throw new Error('the list heading lost its header');
        }

        // Losing this count when the title block went would have hidden the
        // only prompt the counter gets that work is outstanding.
        expect(within(header).getByText('ทั้งหมด 3 บิล')).toBeInTheDocument();
        expect(
            within(header).getByText('ยังมี 2 บิลที่รอลงค่าแรง'),
        ).toBeInTheDocument();
    });
});
