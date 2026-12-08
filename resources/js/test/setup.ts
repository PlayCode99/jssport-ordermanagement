import '@testing-library/jest-dom/vitest';

/**
 * jsdom implements neither the Pointer Capture API nor scrollIntoView, and a
 * Radix Select calls both the moment it is opened with a real click. Without
 * these the dropdown throws instead of opening, so a test can only ever check
 * the trigger — never what the user picked.
 *
 * These are environment gaps, not behaviour: the browser has all three.
 */
if (!Element.prototype.hasPointerCapture) {
    Element.prototype.hasPointerCapture = () => false;
    Element.prototype.setPointerCapture = () => undefined;
    Element.prototype.releasePointerCapture = () => undefined;
}

if (!Element.prototype.scrollIntoView) {
    Element.prototype.scrollIntoView = () => undefined;
}

/**
 * The same gap again, one layer up: a Radix popover is positioned by Floating
 * UI, which watches its anchor with a ResizeObserver. jsdom has none, so the
 * searchable pickers throw on open and a test can never see the list.
 *
 * A stub that observes nothing is enough — jsdom lays nothing out, so there
 * is no resize for it to report either way.
 */
if (typeof globalThis.ResizeObserver === 'undefined') {
    globalThis.ResizeObserver = class {
        observe(): void {}
        unobserve(): void {}
        disconnect(): void {}
    };
}
