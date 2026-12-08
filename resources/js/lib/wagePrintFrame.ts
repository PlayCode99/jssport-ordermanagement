/**
 * The wage document is the production sheet itself, and only the production
 * room's own page knows how to build it. So คำนวนค่าแรง fetches that page
 * into a frame nobody sees, lets it print, and stays where it is. The counter
 * never leaves the wage screen and never sees the production room: all that
 * shows is the printer's own box.
 *
 * Both sides of that arrangement are named here so neither can drift.
 */

/** What the sheet posts back once the paper has gone to the printer. */
export const WAGE_PRINT_SENT_MESSAGE = 'wage-print-sent';

/**
 * Only ever one frame. The sheet before this one has long since printed, and
 * a frame per click would pile up for as long as the screen stays open.
 */
export const WAGE_PRINT_FRAME_ID = 'wage-print-frame';

/**
 * How long the wage screen waits to hear back before it lets the button be
 * pressed again. Longer than the sheet's own waiting (for the page, then its
 * pictures) so a slow bill is not mistaken for a broken one, but not so long
 * that a bill the production room cannot show leaves the button stuck.
 */
export const WAGE_PRINT_GIVE_UP_MS = 15_000;

/** Where one bill's wage document is found. */
export const wagePrintUrl = (orderCode: string, orderId: number): string =>
    `/production/qc?search=${encodeURIComponent(orderCode)}&print_wages=${orderId}`;

/**
 * Puts the sheet in the page without putting it on the screen. Off to the
 * side rather than hidden outright: a frame with no size lays its contents
 * out as if the paper were a sliver, and the sheet measures itself in
 * millimetres before it prints.
 */
export const openWagePrintFrame = (
    owner: Document,
    url: string,
): HTMLIFrameElement => {
    owner.getElementById(WAGE_PRINT_FRAME_ID)?.remove();

    const frame = owner.createElement('iframe');
    frame.id = WAGE_PRINT_FRAME_ID;
    frame.title = 'ใบจ่ายค่าแรง';
    frame.setAttribute('aria-hidden', 'true');
    frame.setAttribute('tabindex', '-1');
    frame.style.cssText =
        'position:fixed;left:-10000px;top:0;width:1200px;height:900px;border:0;';
    frame.src = url;

    owner.body.appendChild(frame);

    return frame;
};
