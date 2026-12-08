import { Head } from '@inertiajs/react';
import {
    AlertTriangle,
    Check,
    History,
    Loader2,
    Plus,
    Printer,
    Search,
    Users,
    X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';

import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';

import {
    WAGE_PRINT_GIVE_UP_MS,
    WAGE_PRINT_SENT_MESSAGE,
    openWagePrintFrame,
    wagePrintUrl,
} from '@/lib/wagePrintFrame';

import {
    formatMoney,
    groupBySheet,
    unassignedCount,
    wageTotal,
} from './wageTypes';
import type {
    WageDetail,
    WageItem,
    WageListRow,
    WageStatus,
} from './wageTypes';

type PageProps = {
    rows: WageListRow[];
};

function csrfToken(): string {
    return (
        document
            .querySelector('meta[name="csrf-token"]')
            ?.getAttribute('content') ?? ''
    );
}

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

const STATUS_LABEL: Record<WageStatus, string> = {
    pending: 'รอคำนวนบิล',
    completed: 'เสร็จสิ้น',
};

function StatusChip({ status }: { status: WageStatus }) {
    // Amber waits, green is settled. The chip spells the state out as well,
    // so colour is never the only signal.
    const className =
        status === 'completed'
            ? 'bg-emerald-100 text-emerald-800 ring-emerald-200'
            : 'bg-amber-100 text-amber-800 ring-amber-200';

    return (
        <span
            className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ${className}`}
        >
            {STATUS_LABEL[status]}
        </span>
    );
}

export default function WageCalculationPage({ rows: initialRows }: PageProps) {
    const [rows, setRows] = useState<WageListRow[]>(initialRows);
    const [searchTerm, setSearchTerm] = useState('');
    const [statusFilter, setStatusFilter] = useState<'all' | WageStatus>('all');

    const [detail, setDetail] = useState<WageDetail | null>(null);
    const [items, setItems] = useState<WageItem[]>([]);
    const [isLoading, setIsLoading] = useState(false);
    const [isSaving, setIsSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [showHistory, setShowHistory] = useState(false);
    const [reopened, setReopened] = useState(false);
    const [isPrinting, setIsPrinting] = useState(false);
    /** The sheet a typed step is being added to, and what is being typed. */
    const [addingTo, setAddingTo] = useState<{
        key: string;
        label: string;
    } | null>(null);
    const [newStep, setNewStep] = useState({
        name: '',
        price: '',
        quantity: '',
    });
    const [addError, setAddError] = useState<string | null>(null);

    const filteredRows = useMemo(() => {
        const keyword = searchTerm.trim().toLowerCase();

        return rows.filter((row) => {
            const matchesSearch =
                keyword.length === 0 ||
                row.order_code.toLowerCase().includes(keyword) ||
                row.job_name.toLowerCase().includes(keyword) ||
                row.customer_name.toLowerCase().includes(keyword);
            const matchesStatus =
                statusFilter === 'all' || row.status === statusFilter;

            return matchesSearch && matchesStatus;
        });
    }, [rows, searchTerm, statusFilter]);

    const pendingCount = useMemo(
        () => rows.filter((row) => row.status === 'pending').length,
        [rows],
    );

    const sheets = useMemo(() => groupBySheet(items), [items]);
    const total = useMemo(() => wageTotal(items), [items]);
    const unassigned = useMemo(() => unassignedCount(items), [items]);
    const isLocked = detail?.status === 'completed' && !reopened;

    const openDetail = async (row: WageListRow) => {
        setIsLoading(true);
        setError(null);
        setReopened(false);
        setShowHistory(false);

        const response = await fetch(`/production/wages/${row.order_id}`, {
            headers: { Accept: 'application/json' },
        });
        const body = (await response
            .json()
            .catch(() => null)) as WageDetail | null;

        setIsLoading(false);

        if (!response.ok || body === null) {
            setError('เปิดรายการค่าแรงไม่สำเร็จ');

            return;
        }

        setDetail(body);
        setItems(body.items);
    };

    /**
     * The wage document is the production sheet itself: printed again once
     * the reading is closed, it comes out with its ผู้ทำ columns filled in.
     * There is no second layout to keep in step with it.
     *
     * So the sheet is fetched out of sight and prints itself. Nothing opens,
     * nothing is navigated to: the counter stays on this screen and the only
     * thing that appears is the printer's own box.
     */
    const printWageSheet = () => {
        if (detail === null || isPrinting) {
            return;
        }

        setIsPrinting(true);
        openWagePrintFrame(
            document,
            wagePrintUrl(detail.order.order_code, detail.order.id),
        );

        // Nothing guarantees an answer — a bill the production room cannot
        // show never reports back — so the button frees itself either way.
        window.setTimeout(() => setIsPrinting(false), WAGE_PRINT_GIVE_UP_MS);
    };

    /**
     * The sheet takes a moment to fetch, build and hold for its pictures.
     * The button says so until the paper is away, rather than sitting there
     * looking broken and collecting a second click that would print twice.
     */
    useEffect(() => {
        const onSheetsSent = (event: MessageEvent) => {
            if (
                event.origin !== window.location.origin ||
                (event.data as { type?: string } | null)?.type !==
                    WAGE_PRINT_SENT_MESSAGE
            ) {
                return;
            }

            setIsPrinting(false);
        };

        window.addEventListener('message', onSheetsSent);

        return () => window.removeEventListener('message', onSheetsSent);
    }, []);

    const closeDetail = () => {
        setDetail(null);
        setItems([]);
        setError(null);
        setReopened(false);
        setShowHistory(false);
    };

    const updateItem = (
        sheetKey: string,
        operationName: string,
        change: Partial<WageItem>,
    ) => {
        setItems((previous) =>
            previous.map((item) =>
                item.sheet_key === sheetKey &&
                item.operation_name === operationName
                    ? { ...item, ...change }
                    : item,
            ),
        );
    };

    const toggleStaff = (item: WageItem, staffId: number) => {
        const next = item.staff_ids.includes(staffId)
            ? item.staff_ids.filter((id) => id !== staffId)
            : [...item.staff_ids, staffId];

        updateItem(item.sheet_key, item.operation_name, {
            staff_ids: next,
            // Naming somebody against a step is saying it was done; making
            // the counter also remember to tick it is a step they will skip.
            is_done: next.length > 0 ? true : item.is_done,
        });
    };

    /**
     * A step the rate card never listed — an alteration, a repair, work
     * nobody had priced. Without this it simply goes unpaid.
     */
    const addTypedStep = () => {
        if (addingTo === null) {
            return;
        }

        const name = newStep.name.trim();
        const price = Number(newStep.price);
        const quantity = Number(newStep.quantity);

        if (name === '') {
            setAddError('กรุณากรอกชื่อรายการ');

            return;
        }

        if (
            items.some(
                (item) =>
                    item.sheet_key === addingTo.key &&
                    item.operation_name === name,
            )
        ) {
            setAddError('ใบงานนี้มีรายการชื่อนี้อยู่แล้ว');

            return;
        }

        if (!Number.isFinite(price) || price < 0) {
            setAddError('ราคาต้องเป็นตัวเลขไม่ติดลบ');

            return;
        }

        if (!Number.isInteger(quantity) || quantity < 1) {
            setAddError('จำนวนต้องเป็นจำนวนเต็มอย่างน้อย 1');

            return;
        }

        setItems((previous) => [
            ...previous,
            {
                sheet_key: addingTo.key,
                sheet_label: addingTo.label,
                operation_name: name,
                unit_price: price,
                quantity,
                total_wage: Math.round(price * quantity * 100) / 100,
                is_done: true,
                is_manual: true,
                staff_ids: [],
            },
        ]);
        setAddingTo(null);
        setNewStep({ name: '', price: '', quantity: '' });
        setAddError(null);
    };

    /** Tick, or clear, every step on one sheet at once. */
    const toggleSheet = (sheetKey: string, done: boolean) => {
        setItems((previous) =>
            previous.map((item) =>
                item.sheet_key === sheetKey ? { ...item, is_done: done } : item,
            ),
        );
    };

    const save = async (complete: boolean) => {
        if (detail === null) {
            return;
        }

        setIsSaving(true);
        setError(null);

        const response = await fetch(`/production/wages/${detail.order.id}`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'X-CSRF-TOKEN': csrfToken(),
                Accept: 'application/json',
            },
            body: JSON.stringify({
                complete,
                // Ticks and names only — never a figure.
                items: items.map((item) => ({
                    sheet_key: item.sheet_key,
                    operation_name: item.operation_name,
                    is_done: item.is_done,
                    staff_ids: item.staff_ids,
                    // Only a typed step carries its own figures. For every
                    // other one the server prices it from the bill and
                    // ignores whatever is sent here.
                    is_manual: item.is_manual,
                    ...(item.is_manual
                        ? {
                              sheet_label: item.sheet_label,
                              unit_price: item.unit_price,
                              quantity: item.quantity,
                          }
                        : {}),
                })),
            }),
        });

        const body = (await response.json().catch(() => null)) as
            | (WageDetail & { rows?: WageListRow[] })
            | { message?: string; errors?: Record<string, string[]> }
            | null;

        setIsSaving(false);

        if (!response.ok) {
            const failure = body as {
                message?: string;
                errors?: Record<string, string[]>;
            } | null;

            setError(
                Object.values(failure?.errors ?? {})[0]?.[0] ??
                    failure?.message ??
                    'บันทึกไม่สำเร็จ',
            );

            return;
        }

        const saved = body as WageDetail & { rows?: WageListRow[] };

        if (Array.isArray(saved.rows)) {
            setRows(saved.rows);
        }

        if (complete) {
            closeDetail();

            return;
        }

        setDetail(saved);
        setItems(saved.items);
        setReopened(false);
    };

    return (
        <>
            <Head title="คำนวนค่าแรง" />

            <div className="flex h-full flex-1 flex-col gap-4 p-4 md:gap-6 md:p-6">
                <section className="flex-1 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
                    <div className="flex flex-col gap-3 border-b border-slate-200 px-4 py-4 md:flex-row md:items-center md:justify-between md:px-5">
                        <div>
                            <h2 className="text-base font-semibold text-slate-900">
                                รายการบิล
                            </h2>
                            <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-slate-500">
                                ทั้งหมด {filteredRows.length} บิล
                                {pendingCount > 0 ? (
                                    <span className="flex items-center gap-1.5 font-semibold text-amber-700">
                                        <AlertTriangle className="size-4 shrink-0 text-amber-600" />
                                        ยังมี {pendingCount} บิลที่รอลงค่าแรง
                                    </span>
                                ) : null}
                            </p>
                        </div>

                        <div className="flex w-full flex-col gap-3 md:w-auto md:flex-row">
                            <div className="relative min-w-0 md:w-80">
                                <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" />
                                <Input
                                    value={searchTerm}
                                    onChange={(event) =>
                                        setSearchTerm(event.target.value)
                                    }
                                    placeholder="ค้นหาเลขที่บิล ชื่องาน หรือลูกค้า"
                                    className="bg-white pl-9"
                                />
                            </div>

                            <Select
                                value={statusFilter}
                                onValueChange={(value: 'all' | WageStatus) =>
                                    setStatusFilter(value)
                                }
                            >
                                <SelectTrigger className="w-full bg-white md:w-[170px]">
                                    <SelectValue placeholder="สถานะ" />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="all">
                                        ทุกสถานะ
                                    </SelectItem>
                                    <SelectItem value="pending">
                                        รอคำนวนบิล
                                    </SelectItem>
                                    <SelectItem value="completed">
                                        เสร็จสิ้น
                                    </SelectItem>
                                </SelectContent>
                            </Select>
                        </div>
                    </div>

                    <div className="overflow-x-auto">
                        <table className="w-full min-w-[960px] table-fixed divide-y divide-slate-200 text-sm">
                            <thead className="bg-slate-50">
                                <tr>
                                    <th className="w-[150px] px-4 py-3 text-left font-semibold text-slate-700">
                                        เลขที่บิล
                                    </th>
                                    <th className="px-4 py-3 text-left font-semibold text-slate-700">
                                        ชื่องาน / ลูกค้า
                                    </th>
                                    <th className="w-[120px] px-4 py-3 text-left font-semibold text-slate-700">
                                        วันที่ตรวจสอบ
                                    </th>
                                    <th className="w-[140px] px-4 py-3 text-right font-semibold text-slate-700">
                                        ค่าแรงรวม
                                    </th>
                                    <th className="w-[140px] px-4 py-3 text-left font-semibold text-slate-700">
                                        สถานะ
                                    </th>
                                    <th className="w-[140px] px-4 py-3 text-left font-semibold text-slate-700">
                                        จัดการ
                                    </th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                                {filteredRows.length === 0 ? (
                                    <tr>
                                        <td
                                            className="px-4 py-10 text-center text-slate-500"
                                            colSpan={6}
                                        >
                                            {rows.length === 0
                                                ? 'ยังไม่มีบิลที่ผ่านห้องตรวจสอบ'
                                                : 'ไม่พบบิลตามเงื่อนไข'}
                                        </td>
                                    </tr>
                                ) : (
                                    filteredRows.map((row) => (
                                        <tr
                                            key={row.order_id}
                                            className="hover:bg-slate-50/60"
                                        >
                                            <td className="px-4 py-3 font-semibold text-slate-900">
                                                {row.order_code}
                                            </td>
                                            <td className="px-4 py-3">
                                                <div className="font-medium text-slate-900">
                                                    {row.job_name || '-'}
                                                </div>
                                                <div className="text-slate-500">
                                                    {row.customer_name || '-'}
                                                </div>
                                            </td>
                                            <td className="px-4 py-3 text-slate-600">
                                                {formatDate(
                                                    row.qc_completed_at,
                                                )}
                                            </td>
                                            <td className="px-4 py-3 text-right font-semibold text-slate-900">
                                                {row.status === 'completed'
                                                    ? `฿ ${formatMoney(row.total_wage)}`
                                                    : '—'}
                                            </td>
                                            <td className="px-4 py-3">
                                                <StatusChip
                                                    status={row.status}
                                                />
                                            </td>
                                            <td className="px-4 py-3">
                                                <Button
                                                    size="sm"
                                                    variant={
                                                        row.status === 'pending'
                                                            ? 'default'
                                                            : 'outline'
                                                    }
                                                    onClick={() =>
                                                        openDetail(row)
                                                    }
                                                    disabled={isLoading}
                                                >
                                                    {row.status === 'pending'
                                                        ? 'คำนวนค่าแรง'
                                                        : 'ดู / แก้ไข'}
                                                </Button>
                                            </td>
                                        </tr>
                                    ))
                                )}
                            </tbody>
                        </table>
                    </div>
                </section>
            </div>

            <Dialog
                open={detail !== null}
                onOpenChange={(open) => {
                    if (!open) {
                        closeDetail();
                    }
                }}
            >
                <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-5xl">
                    <DialogHeader>
                        <DialogTitle className="flex flex-wrap items-center gap-2">
                            คำนวนค่าแรง {detail?.order.order_code}
                            {detail ? (
                                <StatusChip status={detail.status} />
                            ) : null}
                        </DialogTitle>
                        <DialogDescription>
                            {detail?.order.job_name || '-'} ·{' '}
                            {detail?.order.customer_name || '-'}
                            {detail?.completed_at
                                ? ` · ปิดงานโดย ${detail.completed_by ?? '-'} เมื่อ ${formatDate(detail.completed_at)}`
                                : ''}
                        </DialogDescription>
                    </DialogHeader>

                    {isLocked ? (
                        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3">
                            <p className="text-sm text-emerald-900">
                                บิลนี้ปิดงานแล้ว ตัวเลขถูกบันทึกไว้ตายตัว
                                ไม่เปลี่ยนตามตารางราคาอีก
                            </p>
                            <div className="flex flex-wrap items-center gap-2">
                                <Button
                                    size="sm"
                                    onClick={printWageSheet}
                                    disabled={isPrinting}
                                    className="gap-1"
                                >
                                    <Printer className="size-4" />
                                    {isPrinting
                                        ? 'กำลังเตรียมเอกสาร...'
                                        : 'พิมพ์ใบจ่ายค่าแรง'}
                                </Button>
                                <Button
                                    size="sm"
                                    variant="outline"
                                    onClick={() => setReopened(true)}
                                >
                                    แก้ไขย้อนหลัง
                                </Button>
                            </div>
                        </div>
                    ) : null}

                    {detail && reopened ? (
                        <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
                            กำลังแก้ไขบิลที่ปิดแล้ว —
                            ระบบจะบันทึกไว้ว่าใครแก้อะไรเมื่อไร
                        </div>
                    ) : null}

                    {error ? (
                        <p className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                            {error}
                        </p>
                    ) : null}

                    <div className="space-y-4">
                        {sheets.length === 0 ? (
                            <p className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-8 text-center text-sm text-slate-600">
                                บิลนี้ยังไม่มีรายการค่าแรง — ตั้งได้ที่
                                จัดการข้อมูล › เซทราคาใบงาน
                            </p>
                        ) : null}

                        {sheets.map((sheet) => {
                            const allDone = sheet.items.every(
                                (item) => item.is_done,
                            );
                            const doneCount = sheet.items.filter(
                                (item) => item.is_done,
                            ).length;

                            /**
                             * A closed bill is read, not worked through. The
                             * steps nobody did are not part of what happened,
                             * and on a long sheet they outnumber the rest
                             * three to one — so they fold away and the bill
                             * shows the work it actually paid for.
                             */
                            const visibleItems = isLocked
                                ? sheet.items.filter(
                                      (item) => item.staff_ids.length > 0,
                                  )
                                : sheet.items;
                            const foldedAway =
                                sheet.items.length - visibleItems.length;

                            return (
                                <div
                                    key={sheet.key}
                                    // No overflow-hidden: it clipped the staff
                                    // picker, eating its search box and first
                                    // name. The header rounds its own corners
                                    // instead, so the card still looks right.
                                    className="rounded-xl border border-slate-200"
                                >
                                    {/*
                                     * Stays in view while the sheet scrolls:
                                     * on a bill of forty-odd rows you lose
                                     * track of which garment you are ticking
                                     * against the paper in your hand.
                                     */}
                                    <div className="sticky top-0 z-10 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-t-xl border-b border-slate-200 bg-slate-50 px-4 py-3">
                                        <div className="min-w-0">
                                            <p className="text-base font-semibold text-slate-900">
                                                {sheet.label}
                                            </p>
                                            <p className="text-xs text-slate-500">
                                                {sheet.items[0]?.quantity.toLocaleString(
                                                    'th-TH',
                                                )}{' '}
                                                ตัว ·{' '}
                                                {isLocked
                                                    ? `ทำ ${doneCount} รายการ`
                                                    : `ติ๊กแล้ว ${doneCount} จาก ${sheet.items.length} รายการ`}
                                            </p>
                                        </div>

                                        {!isLocked ? (
                                            <div className="flex flex-wrap items-center gap-2">
                                                <Button
                                                    size="sm"
                                                    variant="outline"
                                                    onClick={() =>
                                                        toggleSheet(
                                                            sheet.key,
                                                            !allDone,
                                                        )
                                                    }
                                                >
                                                    {allDone
                                                        ? 'ไม่เลือกทั้งใบ'
                                                        : 'เลือกทั้งใบ'}
                                                </Button>
                                                <Button
                                                    size="sm"
                                                    variant="outline"
                                                    className="gap-1"
                                                    onClick={() => {
                                                        setAddingTo({
                                                            key: sheet.key,
                                                            label: sheet.label,
                                                        });
                                                        setNewStep({
                                                            name: '',
                                                            price: '',
                                                            quantity: String(
                                                                sheet.items[0]
                                                                    ?.quantity ??
                                                                    1,
                                                            ),
                                                        });
                                                        setAddError(null);
                                                    }}
                                                >
                                                    <Plus className="size-4" />
                                                    เพิ่มรายการ
                                                </Button>
                                            </div>
                                        ) : null}
                                    </div>

                                    <div className="divide-y divide-slate-100">
                                        {visibleItems.map((item) => (
                                            <WageItemRow
                                                key={`${item.sheet_key}-${item.operation_name}`}
                                                item={item}
                                                staff={detail?.staff ?? []}
                                                locked={isLocked}
                                                onToggleDone={(done) =>
                                                    updateItem(
                                                        item.sheet_key,
                                                        item.operation_name,
                                                        {
                                                            is_done: done,
                                                        },
                                                    )
                                                }
                                                onToggleStaff={(staffId) =>
                                                    toggleStaff(item, staffId)
                                                }
                                            />
                                        ))}

                                        {visibleItems.length === 0 ? (
                                            <p className="px-4 py-6 text-center text-sm text-slate-500">
                                                ใบนี้ไม่มีรายการที่ลงคนทำไว้
                                            </p>
                                        ) : null}

                                        {foldedAway > 0 ? (
                                            // Said plainly rather than hidden:
                                            // the reader can tell the list is
                                            // short because the work was, not
                                            // because something went missing.
                                            <p className="px-4 py-2.5 text-xs text-slate-400">
                                                อีก {foldedAway} รายการในใบนี้
                                                ไม่มีคนทำ จึงไม่คิดเงิน
                                            </p>
                                        ) : null}
                                    </div>
                                </div>
                            );
                        })}
                    </div>

                    {detail && detail.revisions.length > 0 ? (
                        <div className="rounded-xl border border-slate-200">
                            <button
                                type="button"
                                onClick={() => setShowHistory((open) => !open)}
                                className="flex w-full items-center gap-2 px-4 py-3 text-left text-sm font-semibold text-slate-700"
                            >
                                <History className="size-4" />
                                ประวัติการแก้ไข ({detail.revisions.length})
                            </button>
                            {showHistory ? (
                                <div className="space-y-3 border-t border-slate-200 px-4 py-3">
                                    {detail.revisions.map((revision) => (
                                        <div key={revision.id}>
                                            <p className="text-xs font-semibold text-slate-700">
                                                {revision.user_name} ·{' '}
                                                {formatDate(
                                                    revision.created_at,
                                                )}{' '}
                                                · ฿{' '}
                                                {formatMoney(
                                                    revision.total_before,
                                                )}{' '}
                                                → ฿{' '}
                                                {formatMoney(
                                                    revision.total_after,
                                                )}
                                            </p>
                                            <ul className="mt-1 list-inside list-disc text-xs text-slate-600">
                                                {revision.changes.map(
                                                    (change, index) => (
                                                        <li key={index}>
                                                            {change}
                                                        </li>
                                                    ),
                                                )}
                                            </ul>
                                        </div>
                                    ))}
                                </div>
                            ) : null}
                        </div>
                    ) : null}

                    <div className="sticky bottom-0 -mx-6 -mb-6 border-t border-slate-200 bg-white px-6 py-4">
                        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                            <div>
                                <p className="text-sm text-slate-500">
                                    ค่าแรงรวมที่จะจ่าย
                                </p>
                                <p className="text-3xl font-semibold tracking-tight text-slate-900 tabular-nums">
                                    ฿ {formatMoney(total)}
                                </p>
                                {unassigned > 0 ? (
                                    <p className="mt-1.5 flex items-center gap-1.5 text-sm font-semibold text-amber-700">
                                        <AlertTriangle className="size-4 shrink-0" />
                                        {unassigned} รายการที่ติ๊กไว้
                                        ยังไม่ได้ใส่ชื่อคนทำ — จะยังไม่คิดเงิน
                                    </p>
                                ) : null}
                            </div>

                            <DialogFooter className="gap-2 sm:space-x-0">
                                <Button
                                    variant="outline"
                                    onClick={closeDetail}
                                    disabled={isSaving}
                                >
                                    ปิด
                                </Button>
                                {!isLocked ? (
                                    <>
                                        <Button
                                            variant="outline"
                                            onClick={() => save(false)}
                                            disabled={isSaving}
                                            className="gap-1"
                                        >
                                            {isSaving ? (
                                                <Loader2 className="size-4 animate-spin" />
                                            ) : null}
                                            บันทึกไว้ก่อน
                                        </Button>
                                        <Button
                                            onClick={() => save(true)}
                                            disabled={isSaving}
                                            className="gap-1"
                                        >
                                            {isSaving ? (
                                                <Loader2 className="size-4 animate-spin" />
                                            ) : (
                                                <Check className="size-4" />
                                            )}
                                            ยืนยันและปิดงาน
                                        </Button>
                                    </>
                                ) : null}
                            </DialogFooter>
                        </div>
                    </div>
                </DialogContent>
            </Dialog>
            <Dialog
                open={addingTo !== null}
                onOpenChange={(open) => {
                    if (!open) {
                        setAddingTo(null);
                        setAddError(null);
                    }
                }}
            >
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>เพิ่มรายการค่าแรง</DialogTitle>
                        <DialogDescription>
                            สำหรับงานที่ยังไม่ได้ตั้งราคาไว้ในเซทราคาใบงาน —
                            จะมีผลเฉพาะบิลนี้ใบเดียว ถ้าเป็นงานที่ทำประจำ
                            ควรไปเพิ่มในเซทราคาใบงานด้วย
                        </DialogDescription>
                    </DialogHeader>

                    <div className="grid gap-3">
                        <div className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2">
                            <p className="text-xs font-semibold text-slate-500">
                                ใบงาน
                            </p>
                            <p className="text-sm font-semibold text-slate-900">
                                {addingTo?.label}
                            </p>
                        </div>

                        <div className="space-y-1">
                            <label
                                htmlFor="new_step_name"
                                className="text-sm font-medium text-slate-700"
                            >
                                ชื่อรายการ
                            </label>
                            <Input
                                id="new_step_name"
                                value={newStep.name}
                                onChange={(event) =>
                                    setNewStep((prev) => ({
                                        ...prev,
                                        name: event.target.value,
                                    }))
                                }
                                placeholder="เช่น แก้ไขตะเข็บ"
                            />
                        </div>

                        <div className="grid grid-cols-2 gap-3">
                            <div className="space-y-1">
                                <label
                                    htmlFor="new_step_price"
                                    className="text-sm font-medium text-slate-700"
                                >
                                    ราคาต่อตัว
                                </label>
                                <Input
                                    id="new_step_price"
                                    type="number"
                                    min={0}
                                    step="0.01"
                                    value={newStep.price}
                                    onChange={(event) =>
                                        setNewStep((prev) => ({
                                            ...prev,
                                            price: event.target.value,
                                        }))
                                    }
                                    placeholder="0.00"
                                    className="text-right"
                                />
                            </div>
                            <div className="space-y-1">
                                <label
                                    htmlFor="new_step_qty"
                                    className="text-sm font-medium text-slate-700"
                                >
                                    จำนวน (ตัว)
                                </label>
                                <Input
                                    id="new_step_qty"
                                    type="number"
                                    min={1}
                                    step="1"
                                    value={newStep.quantity}
                                    onChange={(event) =>
                                        setNewStep((prev) => ({
                                            ...prev,
                                            quantity: event.target.value,
                                        }))
                                    }
                                    className="text-right"
                                />
                            </div>
                        </div>

                        {addError ? (
                            <p className="text-sm text-red-600">{addError}</p>
                        ) : null}
                    </div>

                    <DialogFooter>
                        <Button
                            variant="outline"
                            onClick={() => {
                                setAddingTo(null);
                                setAddError(null);
                            }}
                        >
                            ยกเลิก
                        </Button>
                        <Button onClick={addTypedStep}>เพิ่มรายการ</Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </>
    );
}

function WageItemRow({
    item,
    staff,
    locked,
    onToggleDone,
    onToggleStaff,
}: {
    item: WageItem;
    staff: WageDetail['staff'];
    locked: boolean;
    onToggleDone: (done: boolean) => void;
    onToggleStaff: (staffId: number) => void;
}) {
    const [isPickerOpen, setIsPickerOpen] = useState(false);
    const [keyword, setKeyword] = useState('');
    const pickerRef = useRef<HTMLDivElement>(null);

    /**
     * A picker with no way out is a trap: this one could only be shut by
     * finding the same button again. Clicking anywhere else closes it, and
     * so does Escape — stopped from travelling on, or it would take the
     * whole dialog with it and lose everything ticked so far.
     */
    useEffect(() => {
        if (!isPickerOpen) {
            return;
        }

        const onPointerDown = (event: PointerEvent) => {
            if (!pickerRef.current?.contains(event.target as Node)) {
                setIsPickerOpen(false);
            }
        };

        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape') {
                event.stopPropagation();
                setIsPickerOpen(false);
            }
        };

        document.addEventListener('pointerdown', onPointerDown, true);
        document.addEventListener('keydown', onKeyDown, true);

        return () => {
            document.removeEventListener('pointerdown', onPointerDown, true);
            document.removeEventListener('keydown', onKeyDown, true);
        };
    }, [isPickerOpen]);

    const chosen = staff.filter((person) => item.staff_ids.includes(person.id));
    // Somebody already named on this step stays pickable even once switched
    // off, so reopening an old bill does not quietly drop them.
    const options = useMemo(() => {
        const search = keyword.trim().toLowerCase();

        return staff.filter(
            (person) =>
                (person.is_active || item.staff_ids.includes(person.id)) &&
                (search.length === 0 ||
                    person.name.toLowerCase().includes(search) ||
                    (person.position_name ?? '')
                        .toLowerCase()
                        .includes(search)),
        );
    }, [staff, keyword, item.staff_ids]);

    const share =
        item.staff_ids.length > 0 ? item.total_wage / item.staff_ids.length : 0;

    /**
     * Ticked as done, but nobody is named — so the step pays nothing and the
     * money is quietly wrong. This is the one state worth a colour. The rows
     * nobody has touched are not a problem and stay quiet, or every second
     * row on a long sheet would be shouting.
     */
    const isOwedAName = item.is_done && item.staff_ids.length === 0;

    return (
        <div
            className={`flex flex-col gap-2 px-4 py-3 md:flex-row md:items-center md:gap-4 ${
                isOwedAName
                    ? 'bg-amber-50/70'
                    : item.is_done
                      ? 'bg-white'
                      : 'bg-slate-50/40'
            }`}
        >
            <label className="flex min-w-0 flex-1 items-start gap-3 md:items-center">
                <Checkbox
                    checked={item.is_done}
                    disabled={locked}
                    onCheckedChange={(value) => onToggleDone(value === true)}
                    aria-label={`ทำรายการ ${item.operation_name}`}
                    className="mt-0.5 md:mt-0"
                />
                <span className="min-w-0">
                    <span
                        className={`block text-base leading-snug font-semibold ${item.is_done ? 'text-slate-900' : 'text-slate-500'}`}
                    >
                        {item.operation_name}
                        {item.is_manual ? (
                            // Said out loud: this rate was typed on this bill,
                            // not taken from the rate card, so nobody reads it
                            // later as a price the shop actually keeps.
                            <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 align-middle text-[11px] font-semibold text-amber-800 ring-1 ring-amber-200">
                                เพิ่มเอง
                            </span>
                        ) : null}
                    </span>
                    <span className="block text-xs text-slate-500">
                        ฿ {formatMoney(item.unit_price)} ×{' '}
                        {item.quantity.toLocaleString('th-TH')} ตัว
                    </span>
                </span>
            </label>

            {/*
             * The step's own money, in a column of its own. It used to be
             * tacked onto the end of the rate in small grey text, which left
             * the two numbers that matter — what the step is worth and what
             * each person gets — at opposite ends of the row.
             */}
            <span
                className={`shrink-0 text-sm font-semibold tabular-nums md:w-24 md:text-right ${item.is_done ? 'text-slate-900' : 'text-slate-400'}`}
            >
                ฿ {formatMoney(item.total_wage)}
            </span>

            <div className="flex flex-wrap items-center gap-2 md:w-[380px] md:justify-end">
                {chosen.map((person) => (
                    <span
                        key={person.id}
                        className="inline-flex items-center gap-1 rounded-full bg-slate-100 py-1 pr-1 pl-2.5 text-xs font-semibold text-slate-700 ring-1 ring-slate-200"
                    >
                        {person.name}
                        <span className="text-slate-500">
                            ฿ {formatMoney(share)}
                        </span>
                        {!locked ? (
                            <button
                                type="button"
                                onClick={() => onToggleStaff(person.id)}
                                aria-label={`เอา ${person.name} ออกจาก ${item.operation_name}`}
                                className="rounded-full p-0.5 text-slate-400 hover:bg-slate-200 hover:text-slate-700"
                            >
                                <X className="size-3" />
                            </button>
                        ) : null}
                    </span>
                ))}

                {!locked ? (
                    <div className="relative" ref={pickerRef}>
                        <Button
                            size="sm"
                            variant="outline"
                            className="gap-1"
                            onClick={() => setIsPickerOpen((open) => !open)}
                            aria-label={`เพิ่มคนทำ ${item.operation_name}`}
                        >
                            <Users className="size-4" />
                            เพิ่มคนทำ
                        </Button>

                        {isPickerOpen ? (
                            <div className="absolute top-full right-0 z-20 mt-1 w-64 rounded-lg border border-slate-200 bg-white p-2 shadow-lg">
                                <Input
                                    autoFocus
                                    value={keyword}
                                    onChange={(event) =>
                                        setKeyword(event.target.value)
                                    }
                                    placeholder="ค้นหาชื่อหรือตำแหน่ง"
                                    className="mb-2 h-8"
                                />
                                <div className="max-h-56 overflow-y-auto">
                                    {options.length === 0 ? (
                                        <p className="px-2 py-3 text-center text-xs text-slate-500">
                                            ไม่พบพนักงาน — เพิ่มได้ที่
                                            จัดการข้อมูล › พนักงานตัดเย็บ
                                        </p>
                                    ) : (
                                        options.map((person) => {
                                            const picked =
                                                item.staff_ids.includes(
                                                    person.id,
                                                );

                                            return (
                                                <button
                                                    key={person.id}
                                                    type="button"
                                                    onClick={() => {
                                                        onToggleStaff(
                                                            person.id,
                                                        );
                                                        setIsPickerOpen(false);
                                                        setKeyword('');
                                                    }}
                                                    className={`flex w-full items-center justify-between rounded px-2 py-1.5 text-left text-sm hover:bg-slate-100 ${picked ? 'font-semibold text-slate-900' : 'text-slate-700'}`}
                                                >
                                                    <span className="min-w-0 truncate">
                                                        {person.name}
                                                        {person.position_name ? (
                                                            <span className="ml-1 text-xs text-slate-500">
                                                                {
                                                                    person.position_name
                                                                }
                                                            </span>
                                                        ) : null}
                                                    </span>
                                                    {picked ? (
                                                        <Check className="size-4 shrink-0" />
                                                    ) : null}
                                                </button>
                                            );
                                        })
                                    )}
                                </div>
                            </div>
                        ) : null}
                    </div>
                ) : null}

                {isOwedAName ? (
                    <span className="flex items-center gap-1 text-xs font-semibold text-amber-700">
                        <AlertTriangle className="size-3.5" />
                        ยังไม่ได้ใส่ชื่อคนทำ
                    </span>
                ) : null}
            </div>
        </div>
    );
}

WageCalculationPage.layout = () => ({
    breadcrumbs: [
        {
            title: 'คำนวนค่าแรง',
            href: '/production/wages',
        },
    ],
});
