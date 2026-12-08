import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import WageCalculationPage from '@/pages/Payroll/WageCalculation';
import type {
    WageDetail,
    WageItem,
    WageListRow,
} from '@/pages/Payroll/wageTypes';

vi.mock('@inertiajs/react', () => ({
    Head: () => null,
    router: { get: vi.fn(), reload: vi.fn() },
    usePage: () => ({ props: {}, url: '/production/wages' }),
}));

vi.mock('@/layouts/app-layout', () => ({
    default: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

const step = (
    name: string,
    staffIds: number[],
    isDone = staffIds.length > 0,
): WageItem => ({
    sheet_key: 'shirt_kids_short',
    sheet_label: 'เสื้อไซต์เด็ก แขนสั้น',
    operation_name: name,
    unit_price: 5,
    quantity: 5,
    total_wage: 25,
    is_done: isDone,
    is_manual: false,
    staff_ids: staffIds,
});

/** Two steps somebody did, and five nobody touched — a real sheet's shape. */
const items: WageItem[] = [
    step('กลับปก+ทับปกบน', [1]),
    step('โพ้งไหล่', []),
    step('ต่อปก', []),
    step('ทำสาบ', [2]),
    step('ติดสาบ', []),
    step('รังดุม', []),
    step('ติดกระดุม', []),
];

const row: WageListRow = {
    order_id: 29,
    order_code: '01-2026-00029',
    job_name: 'ทดสอบราคา',
    customer_name: 'ลูกค้า UAT',
    branch_name: 'หนองบัวลำภู',
    qc_completed_at: '2026-11-25T08:00:00.000000Z',
    status: 'completed',
    total_wage: 50,
    completed_at: '2026-12-02T15:07:00.000000Z',
};

const detail = (overrides: Partial<WageDetail> = {}): WageDetail => ({
    order: {
        id: 29,
        order_code: '01-2026-00029',
        job_name: 'ทดสอบราคา',
        customer_name: 'ลูกค้า UAT',
        branch_name: 'หนองบัวลำภู',
        due_date: '2026-11-25',
    },
    status: 'completed',
    completed_at: '2026-12-02T15:07:00.000000Z',
    completed_by: 'Owner01',
    items,
    staff: [
        { id: 1, name: 'สมหมาย', position_name: 'ช่างเย็บ', is_active: true },
        { id: 2, name: 'สมหญิง', position_name: 'ช่างเย็บ', is_active: true },
    ],
    revisions: [],
    ...overrides,
});

const openTheReading = async (body: WageDetail = detail()) => {
    vi.stubGlobal(
        'fetch',
        vi.fn(() =>
            Promise.resolve({
                ok: true,
                json: () => Promise.resolve(body),
            } as Response),
        ),
    );

    render(<WageCalculationPage rows={[row]} />);

    fireEvent.click(screen.getByRole('button', { name: 'ดู / แก้ไข' }));

    await screen.findByText(/เสื้อไซต์เด็ก แขนสั้น/);
};

const stepIsOnScreen = (name: string) => screen.queryByText(name) !== null;

describe('reading a closed bill', () => {
    afterEach(() => {
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
    });

    it('shows the work that happened and folds the rest away', async () => {
        await openTheReading();

        expect(stepIsOnScreen('กลับปก+ทับปกบน')).toBe(true);
        expect(stepIsOnScreen('ทำสาบ')).toBe(true);

        // Five steps nobody did would otherwise outnumber the two that
        // matter, which is what made the bill unreadable.
        expect(stepIsOnScreen('โพ้งไหล่')).toBe(false);
        expect(stepIsOnScreen('ติดกระดุม')).toBe(false);
    });

    it('says how many it folded, rather than just losing them', async () => {
        await openTheReading();

        expect(screen.getByText(/อีก 5 รายการในใบนี้/).textContent).toContain(
            'ไม่คิดเงิน',
        );
    });

    it('counts the work in the sheet heading', async () => {
        await openTheReading();

        expect(screen.getByText(/ทำ 2 รายการ/)).toBeInTheDocument();
    });

    it('folds nothing when every step was done', async () => {
        await openTheReading(
            detail({
                items: [step('กลับปก+ทับปกบน', [1]), step('ทำสาบ', [2])],
            }),
        );

        expect(screen.queryByText(/อีก \d+ รายการในใบนี้/)).toBeNull();
    });
});

describe('working through a bill against the paper sheet', () => {
    beforeEach(() => {
        vi.stubGlobal(
            'fetch',
            vi.fn(() =>
                Promise.resolve({
                    ok: true,
                    json: () => Promise.resolve(detail()),
                } as Response),
            ),
        );
    });

    afterEach(() => {
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
    });

    const openForEditing = async () => {
        render(<WageCalculationPage rows={[row]} />);

        fireEvent.click(screen.getByRole('button', { name: 'ดู / แก้ไข' }));

        fireEvent.click(
            await screen.findByRole('button', { name: 'แก้ไขย้อนหลัง' }),
        );
    };

    it('keeps every step on screen, in the order the paper has them', async () => {
        await openForEditing();

        // The counter reads the paper line by line. A step missing from the
        // screen is a step that can never be ticked.
        const names = items.map((item) => item.operation_name);

        names.forEach((name) => {
            expect(stepIsOnScreen(name)).toBe(true);
        });

        const shown = screen
            .getAllByRole('checkbox')
            .map((box) => box.getAttribute('aria-label'));

        expect(shown).toEqual(names.map((name) => `ทำรายการ ${name}`));
    });

    it('shows progress against the whole sheet, not just what is visible', async () => {
        await openForEditing();

        expect(screen.getByText(/ติ๊กแล้ว 2 จาก 7 รายการ/)).toBeInTheDocument();
    });

    it('marks a step ticked with nobody on it, and nothing else', async () => {
        await openForEditing();

        expect(screen.queryByText('ยังไม่ได้ใส่ชื่อคนทำ')).toBeNull();

        fireEvent.click(
            screen.getByRole('checkbox', { name: 'ทำรายการ โพ้งไหล่' }),
        );

        // Exactly one row complains: the one that now claims work nobody
        // will be paid for. The five untouched steps stay quiet.
        expect(screen.getAllByText('ยังไม่ได้ใส่ชื่อคนทำ')).toHaveLength(1);
    });
});
