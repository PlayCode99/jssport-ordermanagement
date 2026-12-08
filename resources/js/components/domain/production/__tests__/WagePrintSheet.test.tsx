import { render, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ProductionBoardPage } from '@/components/domain/production/ProductionBoardPage';
import type { Order } from '@/types/models';

const { mockRouterGet, mockRouterReload } = vi.hoisted(() => ({
    mockRouterGet: vi.fn(),
    mockRouterReload: vi.fn(),
}));

const mockPage = vi.hoisted(() => ({
    props: {} as Record<string, unknown>,
    url: '/production/qc',
}));

vi.mock('@inertiajs/react', () => ({
    Head: () => null,
    router: { get: mockRouterGet, reload: mockRouterReload },
    usePage: () => mockPage,
}));

/**
 * เย็บแขน is on the rate card at 50 but has no entry in the wage map below:
 * the counter either left it unticked or named nobody on it, so it was never
 * paid. The sheet still prints its row — that is the paper the floor checks
 * its own work against — but the money must not count it.
 */
const pricing = {
    components: [
        { name: 'เย็บคอ', child_price: 10, adult_price: 20 },
        { name: 'เย็บแขน', child_price: 25, adult_price: 50 },
    ],
    pants_components: [],
    child_unit_total: 10,
    adult_unit_total: 20,
    pants_child_unit_total: 0,
    pants_adult_unit_total: 0,
    child_total: 0,
    adult_total: 0,
    pants_child_total: 0,
    pants_adult_total: 0,
    grand_total: 0,
};

const WAGE_ORDER_ID = 70;

type OrderItem = {
    item_type: string;
    size_group: string;
    size_label: string;
    quantity: number;
};

const ADULT_ITEM: OrderItem = {
    item_type: 'shirt',
    size_group: 'adults',
    size_label: 'M',
    quantity: 5,
};

const KID_ITEM: OrderItem = {
    item_type: 'shirt',
    size_group: 'kids',
    size_label: '10',
    quantity: 3,
};

const makeOrder = (items: OrderItem[] = [ADULT_ITEM]): Order =>
    ({
        id: WAGE_ORDER_ID,
        order_code: '01-2026-00030',
        job_name: 'ทีมน้องเชลซี',
        job_type: 'ปัก',
        order_status: 'completed',
        order_date: '2026-11-25',
        due_date: '2026-11-30',
        branch: { branch_name: 'หนองบัวลำภู' },
        customer: { customer_name: 'ลูกค้า' },
        creator_user: { name: 'Owner01' },
        items,
        receipts: [],
        status_histories: [],
        specification: {
            screen_print_detail: JSON.stringify({
                schema: 'spec-v2',
                mode: 'matrix',
            }),
        },
        routings: [],
    }) as unknown as Order;

/**
 * Who did each step, as the server sends it once ห้องตรวจสอบ has passed the
 * bill and คำนวนค่าแรง has closed the reading. Absent until then, which is
 * what makes the same sheet print blank for the floor.
 */
const settledWages = {
    'shirt_adults_unspecified|เย็บคอ': {
        workers: [{ name: 'สมหมาย', share: 15 }],
        total: 15,
        is_manual: false,
    },
    'shirt_adults_unspecified|ติดกระดุม': {
        workers: [
            { name: 'สมหญิง', share: 10.5 },
            { name: 'สมชาย', share: 10.5 },
        ],
        total: 21,
        is_manual: true,
        operation_name: 'ติดกระดุม',
        unit_price: 21,
    },
};

/** The second sheet's share of the same bill: 36 + 9 = 45 in all. */
const kidSheetWage = {
    'shirt_kids_unspecified|เย็บคอ': {
        workers: [{ name: 'สมปอง', share: 9 }],
        total: 9,
        is_manual: false,
    },
};

const renderBoard = (wages?: Record<string, unknown>, items?: OrderItem[]) => {
    mockPage.props = {
        productionPricingMap: { [String(WAGE_ORDER_ID)]: pricing },
        ...(wages === undefined
            ? {}
            : { orderWageMap: { [String(WAGE_ORDER_ID)]: wages } }),
    };

    return render(
        <ProductionBoardPage
            orders={[makeOrder(items)]}
            branches={[]}
            pageTitle="ห้องตรวจสอบ"
        />,
    );
};

const printFrames = () => Array.from(document.querySelectorAll('iframe'));

/**
 * Every frame the page makes gets a print it cannot actually perform, and
 * reports back that it was asked. jsdom has neither a printer nor the font
 * set the real frame waits on, so both are stood in for here.
 */
const printCalls: string[] = [];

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
                    // A frame torn down between tests still has its
                    // giving-up timer running, and asks a window whose
                    // document is already gone to print.
                    if (!node.isConnected) {
                        return;
                    }

                    printCalls.push(frameWindow.document.title);
                };
                frameWindow.focus = () => {};
            }
        }

        return appended;
    });
};

describe('the wage document builds and prints itself', () => {
    beforeEach(() => {
        printCalls.length = 0;
        // A print frame is deliberately left in the page, so each test has
        // to start from a page with none of the last one's.
        printFrames().forEach((frame) => frame.remove());
        stubFrameWindow();
    });

    afterEach(() => {
        vi.restoreAllMocks();
        window.history.replaceState({}, '', '/production/qc');
    });

    it('prints without spending a click, which it does not have', async () => {
        // This page is loaded out of sight by คำนวนค่าแรง, so there is no
        // click here for a browser to accept a window from. The sheets have
        // to print from a frame or they never print at all.
        const openSpy = vi.spyOn(window, 'open').mockImplementation(() => null);

        window.history.replaceState(
            {},
            '',
            `/production/qc?search=01-2026-00030&print_wages=${WAGE_ORDER_ID}`,
        );

        renderBoard();

        // The sheets hold back for their pictures, which never arrive here,
        // so the paper goes out on the giving-up timer rather than at once.
        await waitFor(() => expect(printCalls).toHaveLength(1), {
            timeout: 4000,
        });

        expect(printCalls[0]).toContain('ใบจ่ายค่าแรง');
        expect(printCalls[0]).toContain('01-2026-00030');
        expect(openSpy).not.toHaveBeenCalled();
    });

    it('waits for the sheets instead of printing an empty page', async () => {
        window.history.replaceState(
            {},
            '',
            `/production/qc?print_wages=${WAGE_ORDER_ID}`,
        );

        renderBoard();

        await waitFor(() => {
            expect(printFrames()).toHaveLength(1);
        });

        const printed = printFrames()[0].contentDocument;

        expect(printed).not.toBeNull();
        expect(
            printed?.querySelectorAll('.p-print-page').length ?? 0,
        ).toBeGreaterThan(0);
    });

    it('leaves a window that was not asked to print alone', async () => {
        window.history.replaceState({}, '', '/production/qc');

        renderBoard();

        await new Promise((resolve) => setTimeout(resolve, 120));

        expect(printFrames()).toHaveLength(0);
        expect(printCalls).toHaveLength(0);
    });

    it('prints nothing when the bill is not on the page', async () => {
        window.history.replaceState(
            {},
            '',
            '/production/qc?print_wages=999999',
        );

        renderBoard();

        await new Promise((resolve) => setTimeout(resolve, 120));

        expect(printFrames()).toHaveLength(0);
        expect(printCalls).toHaveLength(0);
    });
});

describe('the finished copy of the production sheet', () => {
    beforeEach(() => {
        printCalls.length = 0;
        printFrames().forEach((frame) => frame.remove());
        stubFrameWindow();
        window.history.replaceState(
            {},
            '',
            `/production/qc?print_wages=${WAGE_ORDER_ID}`,
        );
    });

    afterEach(() => {
        vi.restoreAllMocks();
        window.history.replaceState({}, '', '/production/qc');
    });

    const printedSheet = async (
        wages?: Record<string, unknown>,
        items?: OrderItem[],
    ) => {
        renderBoard(wages, items);

        await waitFor(() => expect(printFrames()).toHaveLength(1));

        const printed = printFrames()[0].contentDocument;

        if (printed === null) {
            throw new Error('the sheet never reached the paper');
        }

        return printed;
    };

    const flat = (node: Element | null) =>
        (node?.textContent ?? '').replace(/\s+/g, ' ').trim();

    const titles = (doc: Document) =>
        Array.from(doc.querySelectorAll('.p-page-header-title')).map((node) =>
            (node.textContent ?? '').replace(/\s+/g, ' ').trim(),
        );

    it('says which copy it is, once the names and the money are on it', async () => {
        const printed = await printedSheet(settledWages);

        // The blank sheet and the one printed back out with the work on it
        // are the same layout. Telling them apart across a table used to
        // mean reading down the ผู้ทำ columns.
        expect(titles(printed)).toContain('ใบสั่งผลิต (ฉบับสมบูรณ์)');
        expect(titles(printed)).not.toContain('ใบสั่งผลิต');
    });

    it('lists only the steps that were ticked and signed for', async () => {
        const printed = await printedSheet(settledWages);

        const rows = Array.from(
            printed.querySelectorAll('.p-process-table tbody tr'),
        ).map((row) => flat(row.querySelector('td')));

        // เย็บคอ was paid 15 and ติดกระดุม, typed in on the wage reading, 21.
        // เย็บแขน is on the rate card at 50 and nobody was paid for it: on the
        // finished copy a line with a rate and no money beside it reads as
        // money somebody is still owed.
        expect(rows).toContain('เย็บคอ');
        expect(rows).toContain('ติดกระดุม');
        expect(rows).not.toContain('เย็บแขน');

        const foot = flat(printed.querySelector('.p-process-total'));

        expect(foot).toContain('รวมค่าแรงใบนี้');
        expect(foot).toContain('฿ 36.00');
        expect(foot).not.toContain('86.00');
        expect(foot).toContain('นับเฉพาะ 2 รายการที่ทำและลงชื่อแล้ว');
    });

    it('closes the ค่าแรง table with the money, under its own column', async () => {
        const printed = await printedSheet(settledWages);

        // The figure belongs at the foot of the column it adds up, inside the
        // table that lists what was paid — not off in the bill's facts beside
        // the order number, where it is a figure without its working.
        const foot = printed.querySelector('.p-process-table .p-process-total');

        expect(foot).not.toBeNull();
        expect(foot?.tagName.toLowerCase()).toBe('tfoot');
        expect(
            flat(foot?.querySelector('.p-process-total-amount') ?? null),
        ).toBe('฿ 36.00');

        printed
            .querySelectorAll('.p-page-header, .p-bottom-meta')
            .forEach((block) => {
                expect(block.textContent ?? '').not.toContain('รวมค่าแรง');
            });
    });

    it('gives each sheet its own figure, never the bill’s', async () => {
        const printed = await printedSheet(
            { ...settledWages, ...kidSheetWage },
            [ADULT_ITEM, KID_ITEM],
        );

        const foot = (sheetKey: string) =>
            flat(
                printed.querySelector(
                    `#production-sheet-${sheetKey} .p-process-total`,
                ),
            );

        // Each sheet pays part of the bill — 36 here, 9 there, 45 in all. The
        // person is handed one of these sheets, not the stack, so the bill's
        // own 45 printed under one table would be read as what that table
        // paid.
        expect(foot('shirt_adults_unspecified')).toContain('฿ 36.00');
        expect(foot('shirt_kids_unspecified')).toContain('฿ 9.00');

        expect(printed.body.textContent ?? '').not.toContain('45.00');
        expect(printed.body.textContent ?? '').not.toContain('ทั้งบิล');
    });

    it('stays a plain production sheet while the work is still to do', async () => {
        const printed = await printedSheet();

        // Handed down to the floor before anything is made, a total is what
        // the bill was costed at — and the figure on the paper in somebody's
        // hand is read as the one they are owed.
        expect(titles(printed)).toContain('ใบสั่งผลิต');
        expect(titles(printed)).not.toContain('ใบสั่งผลิต (ฉบับสมบูรณ์)');
        expect(printed.body.textContent ?? '').not.toContain('รวมค่าแรง');

        // And it still carries every step the order was priced at, including
        // the ones the finished copy drops: a step missing from this paper is
        // a step nobody can tick in คำนวนค่าแรง afterwards, so it is work
        // that never gets paid.
        const rows = Array.from(
            printed.querySelectorAll('.p-process-table tbody tr'),
        ).map((row) => flat(row.querySelector('td')));

        expect(rows).toContain('เย็บคอ');
        expect(rows).toContain('เย็บแขน');
    });
});
