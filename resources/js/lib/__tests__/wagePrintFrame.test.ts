import { afterEach, describe, expect, it } from 'vitest';

import {
    WAGE_PRINT_FRAME_ID,
    openWagePrintFrame,
    wagePrintUrl,
} from '@/lib/wagePrintFrame';

const frames = () => Array.from(document.querySelectorAll('iframe'));

afterEach(() => {
    frames().forEach((frame) => frame.remove());
});

describe('fetching the wage document without leaving the screen', () => {
    it('points at the bill, and at that bill only', () => {
        expect(wagePrintUrl('01-2026-00030', 30)).toBe(
            '/production/qc?search=01-2026-00030&print_wages=30',
        );
    });

    it('escapes a bill number that would otherwise break the address', () => {
        expect(wagePrintUrl('01/2026 00030', 30)).toBe(
            '/production/qc?search=01%2F2026%2000030&print_wages=30',
        );
    });

    it('puts the sheet in the page without putting it on the screen', () => {
        const frame = openWagePrintFrame(document, '/production/qc?x=1');

        expect(frames()).toHaveLength(1);
        expect(frame.getAttribute('aria-hidden')).toBe('true');
        expect(frame.getAttribute('tabindex')).toBe('-1');
        expect(frame.style.left).toBe('-10000px');
    });

    it('gives the sheet a real size, because it measures itself in millimetres', () => {
        const frame = openWagePrintFrame(document, '/production/qc?x=1');

        expect(frame.style.width).toBe('1200px');
        expect(frame.style.height).toBe('900px');
    });

    it('keeps one frame however many times the counter prints', () => {
        openWagePrintFrame(document, '/production/qc?x=1');
        openWagePrintFrame(document, '/production/qc?x=2');
        openWagePrintFrame(document, '/production/qc?x=3');

        expect(frames()).toHaveLength(1);
        expect(
            document.getElementById(WAGE_PRINT_FRAME_ID)?.getAttribute('src'),
        ).toBe('/production/qc?x=3');
    });
});
