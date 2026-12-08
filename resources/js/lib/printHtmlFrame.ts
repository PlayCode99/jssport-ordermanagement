/**
 * Printing a document we built ourselves, without leaving the screen.
 *
 * The counter's own prints open a window and write into it, which works
 * because a click pays for the window. This one does not open anything: the
 * person asked for a wage slip while reading a figure on the report, and a
 * second window appearing over that figure is a cost, not a feature. An
 * off-screen frame prints the same document and leaves them where they were.
 *
 * Two things here are load-bearing and look like tidying-up:
 *
 * 1. The frame is left in the page. Removing it while the browser is still
 *    spooling cancels the job, and the paper never comes out.
 * 2. The frame has a real size. The sheet measures itself in millimetres, and
 *    a frame sized zero lays it out as though the paper were zero wide.
 */

export const PRINT_FRAME_ID = 'document-print-frame';

/** Long enough for a slow machine to fetch a logo, short enough to give up. */
export const PRINT_IMAGE_WAIT_MS = 1_800;

function waitForImage(image: HTMLImageElement): Promise<void> {
    if (image.complete && image.naturalWidth > 0) {
        return Promise.resolve();
    }

    return new Promise((resolve) => {
        let settled = false;
        const done = () => {
            if (settled) {
                return;
            }

            settled = true;
            resolve();
        };

        image.addEventListener('load', done, { once: true });
        image.addEventListener('error', done, { once: true });
        window.setTimeout(done, PRINT_IMAGE_WAIT_MS);
    });
}

/**
 * Waits for the document to be able to measure itself, then prints it.
 *
 * Fonts first: the sheet is set in Thai, and printing before the face lands
 * measures the text in a fallback and pushes the last row off the page.
 */
async function sendToPrinter(frameWindow: Window): Promise<void> {
    const fonts = frameWindow.document.fonts as FontFaceSet | undefined;

    if (fonts !== undefined) {
        await fonts.ready.catch(() => undefined);
    }

    await Promise.all(
        Array.from(frameWindow.document.images).map((image) => {
            image.loading = 'eager';
            image.decoding = 'sync';

            return waitForImage(image);
        }),
    );

    frameWindow.focus();
    frameWindow.print();
}

/**
 * Writes `html` into an off-screen frame and sends it to the printer.
 *
 * Returns the frame so a caller can assert on it; the promise settles once
 * the print dialog has been asked for, which is the moment the button that
 * started this can stop saying it is working.
 */
export function printHtmlInFrame(
    owner: Document,
    html: string,
    title: string,
): Promise<void> {
    owner.getElementById(PRINT_FRAME_ID)?.remove();

    const frame = owner.createElement('iframe');
    frame.id = PRINT_FRAME_ID;
    frame.title = title;
    frame.setAttribute('aria-hidden', 'true');
    frame.setAttribute('tabindex', '-1');
    frame.style.cssText =
        'position:fixed;left:-10000px;top:0;width:1200px;height:1600px;border:0;';
    owner.body.appendChild(frame);

    const frameWindow = frame.contentWindow;

    if (frameWindow === null) {
        frame.remove();

        return Promise.resolve();
    }

    frameWindow.document.open();
    frameWindow.document.write(html);
    frameWindow.document.close();

    return sendToPrinter(frameWindow);
}
