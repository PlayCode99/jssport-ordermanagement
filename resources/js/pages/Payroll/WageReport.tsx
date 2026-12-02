import { Head, router } from '@inertiajs/react';
import { ChevronDown, ChevronRight, Coins, Users } from 'lucide-react';
import { useMemo, useState } from 'react';

import { Button } from '@/components/ui/button';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';

import { formatMoney } from './wageTypes';

/** One bill a person's money came from, which is how a figure gets checked. */
type ReportOrder = {
    order_code: string;
    job_name: string;
    completed_at: string | null;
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
    staff: { id: number; name: string; position_name: string | null }[];
    /** Only the months that have anything in them. */
    months: string[];
    filters: { year: number; month: number; staff_id: number | null };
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
    months,
    filters,
}: PageProps) {
    const [openStaffId, setOpenStaffId] = useState<number | null>(null);

    // Years are taken from the months that actually have readings, plus the
    // one being filtered on, so the picker never offers an empty year.
    const years = useMemo(() => {
        const set = new Set<number>(
            months.map((month) => Number(month.slice(0, 4))),
        );
        set.add(filters.year);

        return [...set].sort((a, b) => b - a);
    }, [months, filters.year]);

    const apply = (next: Partial<PageProps['filters']>) => {
        const merged = { ...filters, ...next };

        router.get(
            '/reports/staff-wages',
            {
                year: merged.year,
                month: merged.month,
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
                <section className="rounded-2xl border border-slate-200 bg-gradient-to-r from-slate-50 to-white p-5 shadow-sm md:p-6">
                    <div className="flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
                        <div>
                            <p className="text-xs font-semibold tracking-[0.12em] text-slate-500 uppercase">
                                Staff Wage Report
                            </p>
                            <h1 className="mt-2 text-2xl font-semibold text-slate-900">
                                รายงานค่าแรงพนักงานตัดเย็บ
                            </h1>
                            <p className="mt-2 text-sm text-slate-600">
                                นับเฉพาะบิลที่คำนวนค่าแรงเสร็จสิ้นแล้ว
                                ตามเดือนที่ปิดงาน
                            </p>
                        </div>

                        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3">
                            <p className="text-xs font-semibold tracking-wide text-emerald-700 uppercase">
                                รวมทั้งรอบ
                            </p>
                            <p className="text-2xl font-semibold text-emerald-900">
                                ฿ {formatMoney(grandTotal)}
                            </p>
                        </div>
                    </div>
                </section>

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
                                    filters.staff_id === null
                                        ? ALL_STAFF
                                        : String(filters.staff_id)
                                }
                                onValueChange={(value) =>
                                    apply({
                                        staff_id:
                                            value === ALL_STAFF
                                                ? null
                                                : Number(value),
                                    })
                                }
                            >
                                <SelectTrigger className="w-full bg-white md:w-[200px]">
                                    <SelectValue placeholder="พนักงาน" />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value={ALL_STAFF}>
                                        ทุกคน
                                    </SelectItem>
                                    {staff.map((person) => (
                                        <SelectItem
                                            key={person.id}
                                            value={String(person.id)}
                                        >
                                            {person.name}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>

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
                                    <th className="w-[120px] px-4 py-3 text-right font-semibold text-slate-700">
                                        รายการ
                                    </th>
                                    <th className="w-[170px] px-4 py-3 text-right font-semibold text-slate-700">
                                        ยอดเงินที่ได้
                                    </th>
                                    <th className="w-[150px] px-4 py-3 text-left font-semibold text-slate-700">
                                        จัดการ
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
                                            ยังไม่มีค่าแรงที่ปิดงานในรอบนี้
                                        </td>
                                    </tr>
                                ) : (
                                    rows.map((row) => (
                                        <WageReportRow
                                            key={row.staff_id}
                                            row={row}
                                            isOpen={
                                                openStaffId === row.staff_id
                                            }
                                            onToggle={() =>
                                                setOpenStaffId((current) =>
                                                    current === row.staff_id
                                                        ? null
                                                        : row.staff_id,
                                                )
                                            }
                                        />
                                    ))
                                )}
                            </tbody>
                        </table>
                    </div>
                </section>
            </div>
        </>
    );
}

function WageReportRow({
    row,
    isOpen,
    onToggle,
}: {
    row: ReportRow;
    isOpen: boolean;
    onToggle: () => void;
}) {
    return (
        <>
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
                <td className="px-4 py-3 text-right text-slate-600">
                    {row.item_count.toLocaleString('th-TH')}
                </td>
                <td className="px-4 py-3 text-right text-base font-semibold text-slate-900">
                    ฿ {formatMoney(row.total_wage)}
                </td>
                <td className="px-4 py-3">
                    <Button
                        size="sm"
                        variant="outline"
                        onClick={onToggle}
                        className="gap-1"
                    >
                        {isOpen ? (
                            <ChevronDown className="size-4" />
                        ) : (
                            <ChevronRight className="size-4" />
                        )}
                        มาจากบิลไหน
                    </Button>
                </td>
            </tr>

            {isOpen ? (
                <tr>
                    <td colSpan={5} className="bg-slate-50/60 px-4 py-3">
                        <div className="space-y-3">
                            {row.orders.map((order) => (
                                <div
                                    key={order.order_code}
                                    className="rounded-lg border border-slate-200 bg-white"
                                >
                                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-3 py-2">
                                        <div className="flex flex-wrap items-center gap-2">
                                            <Coins className="size-4 text-slate-400" />
                                            <span className="font-semibold text-slate-900">
                                                {order.order_code}
                                            </span>
                                            <span className="text-slate-500">
                                                {order.job_name}
                                            </span>
                                            <span className="text-xs text-slate-400">
                                                ปิดงาน{' '}
                                                {formatDate(order.completed_at)}
                                            </span>
                                        </div>
                                        <span className="font-semibold text-slate-900">
                                            ฿ {formatMoney(order.total_wage)}
                                        </span>
                                    </div>
                                    <ul className="divide-y divide-slate-100">
                                        {order.items.map((item, index) => (
                                            <li
                                                key={`${item.sheet_label}-${item.operation_name}-${index}`}
                                                className="flex flex-wrap items-center justify-between gap-2 px-3 py-2"
                                            >
                                                <span className="min-w-0 text-slate-700">
                                                    <span className="text-slate-400">
                                                        {item.sheet_label}{' '}
                                                        ·{' '}
                                                    </span>
                                                    {item.operation_name}
                                                </span>
                                                <span className="text-slate-900">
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

                            {row.orders.length === 0 ? (
                                <p className="flex items-center gap-2 text-sm text-slate-500">
                                    <Users className="size-4" />
                                    ไม่พบบิลในรอบนี้
                                </p>
                            ) : null}
                        </div>
                    </td>
                </tr>
            ) : null}
        </>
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
