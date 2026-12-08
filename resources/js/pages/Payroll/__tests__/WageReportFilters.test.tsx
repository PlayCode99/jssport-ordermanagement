import { fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import WageReportPage from '@/pages/Payroll/WageReport';

const { mockRouterGet } = vi.hoisted(() => ({ mockRouterGet: vi.fn() }));

vi.mock('@inertiajs/react', () => ({
    Head: () => null,
    router: { get: mockRouterGet, reload: vi.fn() },
    usePage: () => ({
        props: { auth: { user: { branch_name: 'หนองบัวลำภู' } } },
        url: '/reports/staff-wages',
    }),
}));

vi.mock('@/layouts/app-layout', () => ({
    default: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

const SEWING = 1;
const CUTTING = 2;

/**
 * A shop with enough hands that scrolling a list to find one is the problem
 * being solved. Two of them share a first name, which is exactly the case a
 * search has to get right.
 */
const staff = [
    {
        id: 11,
        name: 'สมหญิง ใจดี',
        position_id: SEWING,
        position_name: 'ช่างเย็บ',
    },
    {
        id: 12,
        name: 'สมหญิง แก้วมณี',
        position_id: SEWING,
        position_name: 'ช่างเย็บ',
    },
    {
        id: 13,
        name: 'ประเสริฐ ทองคำ',
        position_id: SEWING,
        position_name: 'ช่างเย็บ',
    },
    {
        id: 14,
        name: 'วิไล สุขใจ',
        position_id: CUTTING,
        position_name: 'ช่างตัด',
    },
    {
        id: 15,
        name: 'อนันต์ พูลผล',
        position_id: CUTTING,
        position_name: 'ช่างตัด',
    },
    { id: 16, name: 'มานี ไร้สังกัด', position_id: null, position_name: null },
];

const positions = [
    { id: SEWING, name: 'ช่างเย็บ' },
    { id: CUTTING, name: 'ช่างตัด' },
];

type Filters = {
    year: number;
    month: number;
    staff_id: number | null;
    position_id: number | null;
};

const renderReport = (filters: Partial<Filters> = {}) =>
    render(
        <WageReportPage
            rows={[]}
            grand_total={0}
            staff={staff}
            positions={positions}
            months={['2026-12']}
            filters={{
                year: 2026,
                month: 12,
                staff_id: null,
                position_id: null,
                ...filters,
            }}
        />,
    );

/** Open the name picker and hand back the list inside it. */
const openNamePicker = () => {
    fireEvent.click(screen.getByRole('combobox', { name: 'พนักงาน' }));

    return screen.getByRole('listbox');
};

const names = (list: HTMLElement) =>
    within(list)
        .getAllByRole('option')
        .map((option) => (option.textContent ?? '').trim());

describe('finding one person among forty', () => {
    beforeEach(() => {
        mockRouterGet.mockClear();
    });

    it('still offers the whole list to browse, as a dropdown did', () => {
        renderReport();

        const list = openNamePicker();

        // The search is added to the dropdown, not put in its place: somebody
        // who does not know the name still scrolls and picks.
        expect(names(list)).toHaveLength(staff.length + 1);
        expect(names(list)[0]).toContain('ทุกคน');
    });

    it('narrows the list to what was typed', () => {
        renderReport();

        const list = openNamePicker();

        fireEvent.change(screen.getByPlaceholderText('พิมพ์ชื่อพนักงาน'), {
            target: { value: 'แก้วมณี' },
        });

        // Two people are called สมหญิง. Typing the part that tells them
        // apart has to leave one.
        expect(names(list)).toEqual([
            expect.stringContaining('สมหญิง แก้วมณี'),
        ]);
    });

    it('finds a name by a piece from the middle of it', () => {
        renderReport();

        const list = openNamePicker();

        fireEvent.change(screen.getByPlaceholderText('พิมพ์ชื่อพนักงาน'), {
            target: { value: 'ทองคำ' },
        });

        // Surnames are how the floor refers to people, and a search that
        // only matched the start of the name would never find them.
        expect(names(list)).toEqual([
            expect.stringContaining('ประเสริฐ ทองคำ'),
        ]);
    });

    it('says so rather than showing an empty box when nothing matches', () => {
        renderReport();

        openNamePicker();

        fireEvent.change(screen.getByPlaceholderText('พิมพ์ชื่อพนักงาน'), {
            target: { value: 'ไม่มีคนนี้' },
        });

        expect(screen.getByText('ไม่พบชื่อนี้')).toBeInTheDocument();
    });

    it('asks the server for the person that was picked', () => {
        renderReport();

        const list = openNamePicker();

        fireEvent.click(within(list).getByText('วิไล สุขใจ'));

        expect(mockRouterGet).toHaveBeenCalledWith(
            '/reports/staff-wages',
            expect.objectContaining({ staff_id: 14 }),
            expect.anything(),
        );
    });

    it('shows which trade each name belongs to', () => {
        renderReport();

        const list = openNamePicker();

        // Two people with the same first name are told apart by their trade
        // as much as by their surname.
        expect(
            within(list).getAllByText('ช่างเย็บ').length,
        ).toBeGreaterThanOrEqual(3);
    });
});

describe('filtering the round by trade', () => {
    beforeEach(() => {
        mockRouterGet.mockClear();
    });

    it('offers every position the shop keeps, and all of them at once', () => {
        renderReport();

        fireEvent.click(screen.getByRole('combobox', { name: 'ตำแหน่ง' }));

        const list = screen.getByRole('listbox');

        expect(within(list).getByText('ทุกตำแหน่ง')).toBeInTheDocument();
        expect(within(list).getByText('ช่างเย็บ')).toBeInTheDocument();
        expect(within(list).getByText('ช่างตัด')).toBeInTheDocument();
    });

    it('asks the server for the trade that was picked', () => {
        renderReport();

        fireEvent.click(screen.getByRole('combobox', { name: 'ตำแหน่ง' }));
        fireEvent.click(
            within(screen.getByRole('listbox')).getByText('ช่างตัด'),
        );

        expect(mockRouterGet).toHaveBeenCalledWith(
            '/reports/staff-wages',
            expect.objectContaining({ position_id: CUTTING }),
            expect.anything(),
        );
    });

    it('cuts the name list down to that trade', () => {
        renderReport({ position_id: CUTTING });

        const list = openNamePicker();

        // Picking ช่างตัด and then being shown every sewing hand to choose
        // from is the list this filter was supposed to shorten.
        expect(names(list)).toEqual([
            expect.stringContaining('ทุกคน'),
            expect.stringContaining('วิไล สุขใจ'),
            expect.stringContaining('อนันต์ พูลผล'),
        ]);
    });

    it('lets go of a person who is not in the trade being asked for', () => {
        renderReport({ staff_id: 11 });

        fireEvent.click(screen.getByRole('combobox', { name: 'ตำแหน่ง' }));
        fireEvent.click(
            within(screen.getByRole('listbox')).getByText('ช่างตัด'),
        );

        // สมหญิง is a ช่างเย็บ. Asking for ช่างตัด and her at the same time
        // is an empty round with nothing on screen to say why.
        const [, query] = mockRouterGet.mock.calls[0];

        expect(query).toEqual(
            expect.objectContaining({ position_id: CUTTING }),
        );
        expect(query).not.toHaveProperty('staff_id');
    });

    it('keeps a person who is in the trade being asked for', () => {
        renderReport({ staff_id: 11 });

        fireEvent.click(screen.getByRole('combobox', { name: 'ตำแหน่ง' }));
        fireEvent.click(
            within(screen.getByRole('listbox')).getByText('ช่างเย็บ'),
        );

        expect(mockRouterGet.mock.calls[0][1]).toEqual(
            expect.objectContaining({ position_id: SEWING, staff_id: 11 }),
        );
    });
});
