import { Head, router, usePage } from '@inertiajs/react';
import { Printer, Receipt, Search } from 'lucide-react';
import { useMemo, useState } from 'react';

import { SearchableSelect } from '@/components/searchable-select';
import { Button } from '@/components/ui/button';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import { printHtmlInFrame } from '@/lib/printHtmlFrame';

import { buildWageSlipHtml } from './wageSlip';
import { formatMoney } from './wageTypes';

/** One bill a person's money came from, which is how a figure gets checked. */
type ReportOrder = {
    order_code: string;
    job_name: string;
    /** The day ห้องตรวจสอบ passed it, which is why it is in this round. */
    qc_completed_at: string | null;
    total_wage: number;
    items: {
        sheet_label: string;
        operation_name: string;
        share_amount: number;
    }[];
};

type ReportRow = {
    staff_id: number;
    name: string;
    position_name: string | null;
    total_wage: number;
    item_count: number;
    orders: ReportOrder[];
};

type PageProps = {
    rows: ReportRow[];
    grand_total: number;
    staff: {
        id: number;
        name: string;
        position_id: number | null;
        position_name: string | null;
    }[];
    positions: { id: number; name: string }[];
    /** Only the months that have anything in them. */
    months: string[];
    filters: {
        year: number;
        month: number;
        staff_id: number | null;
        position_id: number | null;
    };
};

const THAI_MONTHS = [
    'มกราคม',
    'กุมภาพันธ์',
    'มีนาคม',
    'เมษายน',
    'พฤษภาคม',
    'มิถุนายน',
    'กรกฎาคม',
    'สิงหาคม',
    'กันยายน',
    'ตุลาคม',
    'พฤศจิกายน',
    'ธันวาคม',
];

const ALL_STAFF = 'all';
const ALL_POSITIONS = 'all';

function formatDate(value: string | null): string {
    if (!value) {
        return '-';
    }

    const parsed = new Date(value);

    return Number.isNaN(parsed.getTime())
        ? '-'
        : parsed.toLocaleDateString('th-TH', {
              year: 'numeric',
              month: '2-digit',
              day: '2-digit',
          });
}

export default function WageReportPage({
    rows,
    grand_total: grandTotal,
    staff,
    positions,
    months,
    filters,
}: PageProps) {
    const [openStaffId, setOpenStaffId] = useState<number | null>(null);
    const [isPrinting, setIsPrinting] = useState(false);

    // Read back out of the list rather than copied into the state, so the
    // open sheet follows the figures when the month is changed behind it.
    const openRow = rows.find((row) => row.staff_id === openStaffId) ?? null;

    // The branch heading the slip, from the account printing it. Staff are not
    // filed under a branch; the shop handing the money over is.
    const page = usePage<{
        auth?: { user?: { branch_name?: string | null } | null };
    }>();
    const branchName = page.props.auth?.user?.branch_name ?? '';

    const roundLabel = `${THAI_MONTHS[filters.month - 1]} ${filters.year + 543}`;

    /**
     * The slip for the person whose figure is open.
     *
     * Built from exactly what the popup is showing, so the paper and the
     * screen can never state different money.
     */
    const printSlip = () => {
        if (openRow === null || isPrinting) {
            return;
        }

        setIsPrinting(true);

        const html = buildWageSlipHtml({
            staffName: openRow.name,
            positionName: openRow.position_name,
            roundLabel,
            branchName,
            printedOnLabel: formatDate(new Date().toISOString()),
            itemCount: openRow.item_count,
            total: openRow.total_wage,
            bills: openRow.orders.map((order) => ({
                orderCode: order.order_code,
                jobName: order.job_name,
                completedAtLabel: formatDate(order.qc_completed_at),
                total: order.total_wage,
                jobs: order.items.map((item) => ({
                    operationName: item.operation_name,
                    sheetLabel: item.sheet_label,
                    amount: item.share_amount,
                })),
            })),
        });

        // The button frees itself whatever the printer did, including a
        // browser that refuses to open its box: a slip that cannot be
        // printed must not leave the only button for it stuck saying it is.
        void printHtmlInFrame(document, html, `ใบจ่ายค่าแรง ${openRow.name}`)
            .catch(() => undefined)
            .finally(() => setIsPrinting(false));
    };

    // Years are taken from the months that actually have readings, plus the
    // one being filtered on, so the picker never offers an empty year.
    const years = useMemo(() => {
        const set = new Set<number>(
            months.map((month) => Number(month.slice(0, 4))),
        );
        set.add(filters.year);

        return [...set].sort((a, b) => b - a);
    }, [months, filters.year]);

    /**
     * The names on offer, cut down to the trade being filtered on.
     *
     * Picking ช่างตัด and then being shown every sewing hand to choose from
     * is the list the position filter was supposed to shorten.
     */
    const pickableStaff = useMemo(
        () =>
            filters.position_id === null
                ? staff
                : staff.filter(
                      (person) => person.position_id === filters.position_id,
                  ),
        [staff, filters.position_id],
    );

    const apply = (next: Partial<PageProps['filters']>) => {
        const merged = { ...filters, ...next };

        // A person who is not in the trade now being asked for cannot be the
        // one still being filtered on, and leaving them there would show an
        // empty round with no sign of why.
        if (
            merged.position_id !== null &&
            merged.staff_id !== null &&
            !staff.some(
                (person) =>
                    person.id === merged.staff_id &&
                    person.position_id === merged.position_id,
            )
        ) {
            merged.staff_id = null;
        }

        router.get(
            '/reports/staff-wages',
            {
                year: merged.year,
                month: merged.month,
                ...(merged.position_id !== null
                    ? { position_id: merged.position_id }
                    : {}),
                ...(merged.staff_id !== null
                    ? { staff_id: merged.staff_id }
                    : {}),
            },
            { preserveState: true, preserveScroll: true, replace: true },
        );
    };

    return (
        <>
            <Head title="รายงานค่าแรงพนักงานตัดเย็บ" />

            <div className="flex h-full flex-1 flex-col gap-4 p-4 md:gap-6 md:p-6">
                <section className="flex-1 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
                    <div className="flex flex-col gap-3 border-b border-slate-200 px-4 py-4 md:flex-row md:items-center md:justify-between md:px-5">
                        <div>
                            <h2 className="text-base font-semibold text-slate-900">
                                ค่าแรงรายคน
                            </h2>
                            <p className="text-sm text-slate-500">
                                {rows.length} คน ·{' '}
                                {THAI_MONTHS[filters.month - 1]}{' '}
                                {filters.year + 543}
                            </p>
                        </div>

                        <div className="flex w-full flex-col gap-3 md:w-auto md:flex-row">
                            <Select
                                value={
                                    filters.position_id === null
                                        ? ALL_POSITIONS
                                        : String(filters.position_id)
                                }
                                onValueChange={(value) =>
                                    apply({
                                        position_id:
                                            value === ALL_POSITIONS
                                                ? null
                                                : Number(value),
                                    })
                                }
                            >
                                <SelectTrigger
                                    className="w-full bg-white md:w-[160px]"
                                    aria-label="ตำแหน่ง"
                                >
                                    <SelectValue placeholder="ตำแหน่ง" />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value={ALL_POSITIONS}>
                                        ทุกตำแหน่ง
                                    </SelectItem>
                                    {positions.map((position) => (
                                        <SelectItem
                                            key={position.id}
                                            value={String(position.id)}
                                        >
                                            {position.name}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>

                            <SearchableSelect
                                className="md:w-[220px]"
                                ariaLabel="พนักงาน"
                                placeholder="ทุกคน"
                                searchPlaceholder="พิมพ์ชื่อพนักงาน"
                                emptyLabel="ไม่พบชื่อนี้"
                                value={
                                    filters.staff_id === null
                                        ? ALL_STAFF
                                        : String(filters.staff_id)
                                }
                                onChange={(value) =>
                                    apply({
                                        staff_id:
                                            value === ALL_STAFF
                                                ? null
                                                : Number(value),
                                    })
                                }
                                options={[
                                    { value: ALL_STAFF, label: 'ทุกคน' },
                                    ...pickableStaff.map((person) => ({
                                        value: String(person.id),
                                        label: person.name,
                                        hint: person.position_name,
                                    })),
                                ]}
                            />

                            <Select
                                value={String(filters.month)}
                                onValueChange={(value) =>
                                    apply({ month: Number(value) })
                                }
                            >
                                <SelectTrigger className="w-full bg-white md:w-[150px]">
                                    <SelectValue placeholder="เดือน" />
                                </SelectTrigger>
                                <SelectContent>
                                    {THAI_MONTHS.map((label, index) => (
                                        <SelectItem
                                            key={label}
                                            value={String(index + 1)}
                                        >
                                            {label}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>

                            <Select
                                value={String(filters.year)}
                                onValueChange={(value) =>
                                    apply({ year: Number(value) })
                                }
                            >
                                <SelectTrigger className="w-full bg-white md:w-[120px]">
                                    <SelectValue placeholder="ปี" />
                                </SelectTrigger>
                                <SelectContent>
                                    {years.map((year) => (
                                        <SelectItem
                                            key={year}
                                            value={String(year)}
                                        >
                                            {year + 543}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>
                    </div>

                    <div className="overflow-x-auto">
                        <table className="w-full min-w-[820px] table-fixed divide-y divide-slate-200 text-sm">
                            <thead className="bg-slate-50">
                                <tr>
                                    <th className="px-4 py-3 text-left font-semibold text-slate-700">
                                        ชื่อ
                                    </th>
                                    <th className="w-[200px] px-4 py-3 text-left font-semibold text-slate-700">
                                        ตำแหน่ง
                                    </th>
                                    <th className="w-[130px] px-4 py-3 text-right font-semibold text-slate-700">
                                        จำนวนงาน
                                    </th>
                                    <th className="w-[170px] px-4 py-3 text-right font-semibold text-slate-700">
                                        ต้องจ่าย
                                    </th>
                                    <th className="w-[160px] px-4 py-3 text-left font-semibold text-slate-700">
                                        <span className="sr-only">
                                            ดูที่มาของยอด
                                        </span>
                                    </th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                                {rows.length === 0 ? (
                                    <tr>
                                        <td
                                            className="px-4 py-10 text-center text-slate-500"
                                            colSpan={5}
                                        >
                                            ยังไม่มีค่าแรงที่ตรวจสอบผ่านในรอบนี้
                                        </td>
                                    </tr>
                                ) : (
                                    rows.map((row) => (
                                        <WageReportRow
                                            key={row.staff_id}
                                            row={row}
                                            onOpen={() =>
                                                setOpenStaffId(row.staff_id)
                                            }
                                        />
                                    ))
                                )}
                            </tbody>

                            {/*
                             * The sum sits under the column it sums, where
                             * the person counting money can run a finger down
                             * the figures and land on it.
                             */}
                            {rows.length > 0 ? (
                                <tfoot className="border-t-2 border-slate-300 bg-slate-50">
                                    <tr>
                                        <td
                                            className="px-4 py-3 font-semibold text-slate-700"
                                            colSpan={3}
                                        >
                                            รวม {rows.length} คน
                                        </td>
                                        <td className="px-4 py-3 text-right text-lg font-semibold text-slate-900 tabular-nums">
                                            ฿ {formatMoney(grandTotal)}
                                        </td>
                                        <td />
                                    </tr>
                                </tfoot>
                            ) : null}
                        </table>
                    </div>
                </section>
            </div>

            {/*
             * Where one person's figure came from. Opened while the money is
             * being counted out, so it answers in the order the question is
             * asked: how much, from how many bills, then bill by bill.
             */}
            <Dialog
                open={openRow !== null}
                onOpenChange={(open) => {
                    if (!open) {
                        setOpenStaffId(null);
                    }
                }}
            >
                <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
                    <DialogHeader>
                        <DialogTitle>{openRow?.name}</DialogTitle>
                        <DialogDescription>
                            {openRow?.position_name ?? 'ยังไม่ระบุตำแหน่ง'} ·
                            รอบ {THAI_MONTHS[filters.month - 1]}{' '}
                            {filters.year + 543}
                        </DialogDescription>
                    </DialogHeader>

                    {openRow ? (
                        <>
                            <div className="flex flex-wrap items-end justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-5 py-4">
                                <div>
                                    <p className="text-sm font-medium text-emerald-800">
                                        ต้องจ่ายคนนี้
                                    </p>
                                    <p className="text-3xl font-semibold tracking-tight text-emerald-900 tabular-nums">
                                        ฿ {formatMoney(openRow.total_wage)}
                                    </p>
                                </div>
                                <p className="text-sm text-emerald-800">
                                    {openRow.orders.length} บิล ·{' '}
                                    {openRow.item_count.toLocaleString('th-TH')}{' '}
                                    งาน
                                </p>
                            </div>

                            <div className="space-y-3">
                                {openRow.orders.map((order) => (
                                    <div
                                        key={order.order_code}
                                        className="overflow-hidden rounded-xl border border-slate-200"
                                    >
                                        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-4 py-3">
                                            <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
                                                <Receipt className="size-4 shrink-0 text-slate-400" />
                                                <span className="font-semibold text-slate-900">
                                                    {order.order_code}
                                                </span>
                                                <span className="text-slate-600">
                                                    {order.job_name}
                                                </span>
                                                <span className="text-xs text-slate-400">
                                                    ตรวจสอบ{' '}
                                                    {formatDate(
                                                        order.qc_completed_at,
                                                    )}
                                                </span>
                                            </div>
                                            <span className="font-semibold text-slate-900 tabular-nums">
                                                ฿{' '}
                                                {formatMoney(order.total_wage)}
                                            </span>
                                        </div>

                                        <ul className="divide-y divide-slate-100">
                                            {order.items.map((item, index) => (
                                                <li
                                                    key={`${item.sheet_label}-${item.operation_name}-${index}`}
                                                    className="flex items-center justify-between gap-4 px-4 py-2.5"
                                                >
                                                    <span className="min-w-0">
                                                        <span className="block text-sm text-slate-900">
                                                            {
                                                                item.operation_name
                                                            }
                                                        </span>
                                                        <span className="block text-xs text-slate-500">
                                                            {item.sheet_label}
                                                        </span>
                                                    </span>
                                                    <span className="shrink-0 text-sm font-semibold text-slate-900 tabular-nums">
                                                        ฿{' '}
                                                        {formatMoney(
                                                            item.share_amount,
                                                        )}
                                                    </span>
                                                </li>
                                            ))}
                                        </ul>
                                    </div>
                                ))}

                                {openRow.orders.length === 0 ? (
                                    <p className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-8 text-center text-sm text-slate-600">
                                        ไม่พบบิลของคนนี้ในรอบนี้
                                    </p>
                                ) : null}
                            </div>

                            <DialogFooter>
                                <Button
                                    type="button"
                                    variant="outline"
                                    onClick={() => setOpenStaffId(null)}
                                >
                                    ปิด
                                </Button>
                                {/* The slip is what the person signs when the
                                    money changes hands, so it prints the same
                                    lines being read here. */}
                                <Button
                                    type="button"
                                    onClick={printSlip}
                                    disabled={isPrinting}
                                >
                                    <Printer className="size-4" />
                                    {isPrinting
                                        ? 'กำลังเตรียมเอกสาร...'
                                        : 'พิมพ์ใบจ่ายค่าแรง'}
                                </Button>
                            </DialogFooter>
                        </>
                    ) : null}
                </DialogContent>
            </Dialog>
        </>
    );
}

function WageReportRow({
    row,
    onOpen,
}: {
    row: ReportRow;
    onOpen: () => void;
}) {
    return (
        <tr className="hover:bg-slate-50/60">
            <td className="px-4 py-3 text-base leading-snug font-semibold text-slate-900">
                {row.name}
            </td>
            <td className="px-4 py-3">
                {row.position_name ? (
                    <span className="inline-flex items-center rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700 ring-1 ring-slate-200">
                        {row.position_name}
                    </span>
                ) : (
                    <span className="text-slate-400">ยังไม่ระบุ</span>
                )}
            </td>
            <td className="px-4 py-3 text-right text-slate-600 tabular-nums">
                {row.item_count.toLocaleString('th-TH')} งาน
            </td>
            <td className="px-4 py-3 text-right text-lg font-semibold text-slate-900 tabular-nums">
                ฿ {formatMoney(row.total_wage)}
            </td>
            <td className="px-4 py-3">
                <Button
                    size="sm"
                    variant="outline"
                    onClick={onOpen}
                    className="gap-1.5"
                >
                    <Search className="size-4" />
                    ดูที่มาของยอด
                </Button>
            </td>
        </tr>
    );
}

WageReportPage.layout = () => ({
    breadcrumbs: [
        {
            title: 'รายงานค่าแรงพนักงานตัดเย็บ',
            href: '/reports/staff-wages',
        },
    ],
});
