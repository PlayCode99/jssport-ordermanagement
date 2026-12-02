import { describe, expect, it } from 'vitest';

import { typedWageRows, wageWorkerCell } from '../ProductionBoardPage';

/**
 * The two ผู้ทำ columns on a production sheet.
 *
 * The sheet has always left them blank for the floor to write names into by
 * hand. Once ห้องตรวจสอบ has passed the bill and the wages are read off,
 * printing the same sheet again fills them in — and that printout is the
 * wage document. One sheet, one layout: blank before the work, filled after.
 */
const NBSP = ' ';

const workers = (names: [string, number][]) => ({
    'shirt_adults_short|ตัด': {
        workers: names.map(([name, share]) => ({ name, share })),
        total: names.reduce((sum, [, share]) => sum + share, 0),
    },
});

describe('the ผู้ทำ columns on a production sheet', () => {
    it('stays blank while the bill has no wages read off it', () => {
        // Nothing to print yet, so the floor still has somewhere to write.
        expect(wageWorkerCell({}, 'shirt_adults_short', 'ตัด', 0)).toBe(NBSP);
        expect(wageWorkerCell({}, 'shirt_adults_short', 'ตัด', 1)).toBe(NBSP);
    });

    it('stays blank for a step the reading does not cover', () => {
        const map = workers([['สมชาย', 60]]);

        expect(wageWorkerCell(map, 'shirt_adults_short', 'เย็บ', 0)).toBe(NBSP);
        expect(wageWorkerCell(map, 'pants_adults_long', 'ตัด', 0)).toBe(NBSP);
    });

    it('prints the name and the share once the wages are closed', () => {
        const map = workers([['สมชาย', 60]]);

        expect(wageWorkerCell(map, 'shirt_adults_short', 'ตัด', 0)).toBe(
            'สมชาย 60.00',
        );
        // One person, so the second column has nothing to say.
        expect(wageWorkerCell(map, 'shirt_adults_short', 'ตัด', 1)).toBe(NBSP);
    });

    it('puts the second pair of hands in the second column', () => {
        const map = workers([
            ['สมชาย', 30],
            ['สมหญิง', 30],
        ]);

        expect(wageWorkerCell(map, 'shirt_adults_short', 'ตัด', 0)).toBe(
            'สมชาย 30.00',
        );
        expect(wageWorkerCell(map, 'shirt_adults_short', 'ตัด', 1)).toBe(
            'สมหญิง 30.00',
        );
    });

    it('carries a third pair of hands rather than dropping them', () => {
        const map = workers([
            ['สมชาย', 20],
            ['สมหญิง', 20],
            ['สมศรี', 20],
        ]);

        // Two columns, three people. Letting the third fall off the paper
        // would be somebody working and never being shown as paid.
        expect(wageWorkerCell(map, 'shirt_adults_short', 'ตัด', 1)).toBe(
            'สมหญิง 20.00, สมศรี 20.00',
        );
    });
});

describe('work typed in on the wage reading', () => {
    const map = {
        'shirt_adults_short|ตัด': {
            workers: [{ name: 'สมชาย', share: 60 }],
            total: 60,
            is_manual: false,
        },
        'shirt_adults_short|แก้ไขตะเข็บ': {
            workers: [{ name: 'สมหญิง', share: 30 }],
            total: 30,
            is_manual: true,
            operation_name: 'แก้ไขตะเข็บ',
            unit_price: 7.5,
        },
        'pants_adults_long|ติดยางยืด': {
            workers: [{ name: 'สมศรี', share: 12 }],
            total: 12,
            is_manual: true,
            operation_name: 'ติดยางยืด',
            unit_price: 3,
        },
    };

    it('gets a row of its own, because the rate card has none for it', () => {
        // Without this the paper somebody is paid against would be missing
        // the very step they were paid for.
        expect(typedWageRows(map, 'shirt_adults_short')).toEqual([
            { operation_name: 'แก้ไขตะเข็บ', unit_price: 7.5 },
        ]);
    });

    it('stays on the sheet it was added to', () => {
        expect(typedWageRows(map, 'pants_adults_long')).toEqual([
            { operation_name: 'ติดยางยืด', unit_price: 3 },
        ]);
    });

    it('adds no row for a step the rate card already prices', () => {
        // ตัด is on the card, so it already has a row; adding another would
        // pay it twice on the paper.
        expect(
            typedWageRows(map, 'shirt_adults_short').map(
                (step) => step.operation_name,
            ),
        ).not.toContain('ตัด');
    });

    it('adds nothing at all before any wages are read off', () => {
        expect(typedWageRows({}, 'shirt_adults_short')).toEqual([]);
    });
});
