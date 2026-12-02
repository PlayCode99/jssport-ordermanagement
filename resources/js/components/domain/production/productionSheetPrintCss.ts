/**
 * The stylesheet a production sheet is printed with.
 *
 * Lifted out of ProductionBoardPage so the wage document can be printed
 * on exactly the same paper. Copying it would have left two stylesheets
 * drifting apart, and the whole point of the wage document is that the
 * floor recognises it as the sheet they already hold.
 *
 * `scope` only decides the page orientation: the group sheets are laid
 * out across the page and need its width, while a name list is a narrow
 * column of people and prints upright.
 */
export function productionSheetPrintCss({
    scope,
    branchHeaderColor,
    artworkHeight,
}: {
    scope: 'all' | 'roster';
    /** The branch's own colour, which heads its paperwork. */
    branchHeaderColor: string;
    /** Fixed, so a sheet with a picture and one without line up. */
    artworkHeight: string;
}): string {
    return `
                        /* The group sheets are laid out across the page and
                           need its width. The name list is a narrow column of
                           people, so it prints upright — the same way the
                           counter prints the customer's copy, which is what
                           the floor checks it against. */
                        @page { size: A4 ${scope === 'roster' ? 'portrait' : 'landscape'}; margin: 5mm; }
                        ${scope === 'roster' ? '.p-print-page-flow { min-height: 275mm; }' : ''}
                        * { box-sizing: border-box; }
                        body { font-family: "Noto Sans Thai", Arial, sans-serif; margin: 0; padding: 0; color: #0f172a; font-size: 13px; }
                        .p-sheet { width: 100%; }
                        .p-card { border: 1.2px solid #111827; border-radius: 2px; background: #ffffff; }
                        .p-head { border: 1.8px solid #0f172a; background: ${branchHeaderColor}; color: #ffffff; padding: 4px 6px; margin-bottom: 4px; display: grid; grid-template-columns: 1fr auto; gap: 4px; align-items: start; }
                        .p-head h2 { margin: 0 0 3px; font-size: 20px; line-height: 1.1; }
                        .p-head-title { display: inline-block; background: ${branchHeaderColor}; color: #ffffff; padding: 1px 7px; border-radius: 2px; }
                        .p-head p { margin: 0; font-size: 13px; line-height: 1.3; color: #ffffff; }
                        .p-head strong { color: #ffffff; }
                        .p-head .p-muted { color: #dbeafe; }
                        .p-head-emphasis { display: inline-flex; align-items: center; gap: 3px; border: 1px solid #bfdbfe; background: rgba(255, 255, 255, 0.12); color: #ffffff; padding: 0 6px; border-radius: 999px; font-weight: 700; }
                        .p-head-meta { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 1px 8px; margin-top: 1px; }
                        .p-badge { border: 1.2px solid #bfdbfe; border-radius: 2px; padding: 5px 8px; min-width: 165px; text-align: right; font-size: 13px; background: rgba(255, 255, 255, 0.10); color: #ffffff; }
                        .p-badge strong { display: block; font-size: 21px; line-height: 1.1; color: #ffffff; }
                        .p-barcode-wrap { margin-top: 3px; border: 1px solid #111827; padding: 1px 2px; background: #ffffff; text-align: center; }
                        .p-barcode-wrap svg { display: block; width: 100%; height: 14mm; }
                        .p-barcode-fallback { font-size: 11px; font-weight: 700; letter-spacing: 0.04em; }
                        .p-grid { display: grid; grid-template-columns: 1fr; gap: 6px; margin-bottom: 6px; }
                        .p-block { padding: 6px; }
                        .p-title { margin: 0 0 5px; font-size: 14px; font-weight: 700; border-bottom: 1.2px solid #111827; padding-bottom: 3px; }
                        .p-muted { color: #334155; font-size: 13px; }
                        .p-image-grid { display: flex; flex-direction: row; flex-wrap: nowrap; gap: 6px; overflow-x: auto; padding-bottom: 2px; }
                        .p-image-card { flex: 0 0 180px; border: 1.2px solid #111827; background: #f8fafc; border-radius: 4px; padding: 4px; overflow: hidden; }
                        .p-image-wrap { border: 1.2px solid #cbd5e1; height: 60mm; width: 100%; display: flex; align-items: center; justify-content: center; background: #f8fafc; overflow: hidden; border-radius: 3px; }
                        .p-image-wrap { border: 1.2px solid #cbd5e1; height: ${artworkHeight}; min-height: ${artworkHeight}; max-height: ${artworkHeight}; width: 100%; display: flex; align-items: center; justify-content: center; background: #f8fafc; overflow: hidden; border-radius: 3px; }
                        .p-image-wrap img { max-width: 100%; max-height: 100%; object-fit: contain; display: block; }
                        table { width: 100%; border-collapse: collapse; }
                        th, td { border: 1.2px solid #111827; padding: 4px 6px; font-size: 13px; line-height: 1.35; vertical-align: top; }
                        th { background: #eef2f7; font-weight: 700; }
                        .text-right { text-align: right; }
                        .text-center { text-align: center; }
                        .text-danger { color: #b91c1c; }
                        .p-section { margin-top: 6px; }
                        .p-two-col { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
                        .p-spec-group { border: 1.2px solid #111827; background: #ffffff; border-radius: 2px; overflow: hidden; }
                        .p-spec-group h4 { margin: 0; background: #f1f5f9; padding: 5px 8px; font-size: 14px; font-weight: 700; color: #0f172a; }
                        .p-spec-table { width: 100%; border-collapse: collapse; font-size: 13px; }
                        .p-spec-table td { border-top: 1px solid #cbd5e1; padding: 4px 6px; vertical-align: top; line-height: 1.35; }
                        .p-spec-table td:first-child { width: 46%; border-right: 1px solid #cbd5e1; background: #f8fafc; font-weight: 700; }
                        .p-spec-table tr:first-child td { border-top: none; }
                        .p-foot { margin-top: 6px; display: grid; grid-template-columns: 1fr auto; gap: 6px; align-items: end; }
                        .p-foot p { margin: 2px 0; font-size: 14px; }
                        .p-total { font-size: 19px; font-weight: 700; }
                        .p-note { margin-top: 3px; font-size: 12px; color: #475569; }
                        .p-tight { letter-spacing: -0.1px; }
                        .p-print-page { border: 1.2px solid #111827; border-radius: 4px; background: #ffffff; padding: 10px; }
                        .p-print-page + .p-print-page { margin-top: 10px; }
                        .p-page-header { border: 1.2px solid #78350f; border-radius: 4px; background: #b45309; color: #ffffff; padding: 4px 6px; margin-bottom: 4px; }
                        .p-page-header-grid { display: grid; grid-template-columns: 34mm minmax(0, 1fr) minmax(0, 1fr) 330px; gap: 10px; align-items: start; }
                        .p-page-header-logo { background: #ffffff; border-radius: 3px; padding: 4px 6px; display: flex; align-items: center; justify-content: center; }
                        .p-page-header-logo img { width: 100%; max-height: 18mm; object-fit: contain; display: block; }
                        .p-page-header-title { margin: 0 0 3px; font-size: 20px; line-height: 1.1; font-weight: 800; }
                        .p-page-header-col { display: grid; gap: 1px; }
                        .p-page-header-row { margin: 0; font-size: 13px; line-height: 1.35; color: #fef3c7; }
                        .p-page-header-row strong { color: #ffffff; font-weight: 800; overflow-wrap: anywhere; }
                        .p-page-header-label { color: #fef3c7; font-weight: 700; }
                        .p-page-header-right { border: 1px solid #fcd34d; border-radius: 3px; background: rgba(255, 255, 255, 0.08); padding: 3px 5px; }
                        .p-page-header-barcode { margin-top: 2px; border: 1px solid #78350f; border-radius: 2px; background: #ffffff; padding: 1px 2px; text-align: center; }
                        .p-page-header-barcode svg { display: block; width: 100%; height: 14mm; }
                        .p-page-header-code { margin: 2px 0 0; color: #1f2937; font-size: 12px; font-weight: 700; letter-spacing: 0.02em; }
                        /* The costing column used to stop wherever its rows ran out,
                           leaving a block of white down the right of the sheet while the
                           artwork column ran on. Both columns now stretch to the same
                           height and the costing table fills its card, so the space is
                           spent on writing room instead. */
                        .p-form-grid { display: grid; grid-template-columns: minmax(0, 58fr) minmax(0, 42fr); gap: 8px; align-items: stretch; }
                        .p-form-left, .p-form-right { border: 0; border-radius: 2px; overflow: hidden; background: #fff; }
                        .p-form-right { display: flex; flex-direction: column; }
                        .p-form-right .p-form-body { flex: 1 1 auto; display: flex; flex-direction: column; }
                        .p-form-right .p-process-table { flex: 1 1 auto; height: 100%; }
                        .p-yellow-head { background: #facc15; color: #111827; font-weight: 700; padding: 6px 8px; border-bottom: 1.2px solid #111827; font-size: 15px; }
                        .p-size-chip { display: inline-flex; align-items: center; border: 1.2px solid #111827; padding: 3px 10px; border-radius: 999px; font-size: 13px; font-weight: 700; background: #fef9c3; }
                        .p-form-body { padding: 6px; }
                        /* The work sheet's own stylesheet, which travels with the
                           markup, owns the artwork band. These rules only fill in
                           the parts of it the sheet does not set for itself: a
                           fixed 50mm cap here used to win on specificity and hold
                           the picture to a third of the band it was given. */
                        .p-artwork-box { border: 1.2px solid #111827; background: #f8fafc; display: flex; align-items: center; justify-content: center; overflow: hidden; }
                        .p-artwork-box img { width: 100%; height: 100%; object-fit: contain; }
                        .p-artwork-empty { color: #64748b; font-size: 10px; font-weight: 600; }
                        .p-spec-title { margin: 8px 0 4px; font-weight: 700; font-size: 15px; color: #0f172a; }
                        .p-spec-grid { width: 100%; border-collapse: collapse; }
                        .p-spec-grid td { border: 1px solid #111827; padding: 4px 6px; font-size: 13px; }
                        .p-spec-grid td:first-child { width: 42%; background: #f8fafc; font-weight: 700; }
                        .p-size-bar { margin-top: 4px; }
                        .p-size-bar th, .p-size-bar td { border: 1px solid #111827; font-size: 13px; padding: 4px 5px; text-align: center; }
                        .p-size-bar thead th { background: #fde68a; font-weight: 700; }
                        .p-size-total { background: #fde68a; font-weight: 700; }
                        .p-size-filled { background: #bbf7d0; color: #14532d; font-weight: 700; }
                        .p-process-table { width: 100%; border-collapse: collapse; table-layout: fixed; }
                        .p-process-table th, .p-process-table td { border: 1px solid #111827; padding: 4px 6px; font-size: 13px; }
                        .p-process-table thead th { background: #fde68a; font-weight: 700; }
                        .p-process-table th:first-child, .p-process-table td:first-child { white-space: normal; word-break: normal; overflow-wrap: break-word; }
                        .p-process-table th:nth-child(2), .p-process-table td:nth-child(2) { white-space: nowrap; }
                        .p-signature-row { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 6px; margin-top: 6px; }
                        .p-sign-box { border: 1px solid #111827; min-height: 30px; padding: 4px 6px; font-size: 12px; }
                        .p-bottom-meta { margin-top: 8px; display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; font-size: 13px; }
                        @media print {
                            .p-dialog-only { display: none !important; }
                            .p-preview-only { display: none !important; }
                            /* Every sheet starts at the top of its own page. The
                               sibling selector is spelled out because a rule that
                               only spaced the sheets on screen would otherwise
                               outrank a plain .p-print-page reset. */
                            .p-print-page,
                            .p-print-page + .p-print-page {
                                page-break-after: always;
                                break-after: page;
                                margin: 0;
                            }
                            .p-print-page:last-child {
                                page-break-after: auto;
                                break-after: auto;
                            }
                        }
`;
}
