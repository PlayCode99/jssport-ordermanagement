import { Head, Link } from '@inertiajs/react';
import { Pencil, Plus, Power, Search, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';

import { Button } from '@/components/ui/button';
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

/**
 * The people who cut and sew, by name.
 *
 * Kept apart from ผู้ใช้งาน: a sewing hand is paid by the piece and most of
 * them never sign in, so tying wages to a login would mean an account each.
 * Kept apart from จัดการทีม too — a team is who a job went to, this is who
 * to pay.
 */
type SewingStaffRow = {
    id: number;
    name: string;
    sewing_position_id: number | null;
    position_name: string | null;
    display_order: number;
    is_active: boolean;
};

type PositionOption = {
    id: number;
    name: string;
    is_active: boolean;
};

type PageProps = {
    rows: SewingStaffRow[];
    positions: PositionOption[];
};

type FormState = {
    name: string;
    sewing_position_id: string;
    is_active: boolean;
};

/** The Select cannot hold an empty value, so "no position" is a word. */
const NO_POSITION = 'none';

const INITIAL_FORM: FormState = {
    name: '',
    sewing_position_id: NO_POSITION,
    is_active: true,
};

function csrfToken(): string {
    return (
        document
            .querySelector('meta[name="csrf-token"]')
            ?.getAttribute('content') ?? ''
    );
}

export default function SewingStaffPage({
    rows: initialRows,
    positions,
}: PageProps) {
    const [rows, setRows] = useState<SewingStaffRow[]>(initialRows);
    const [searchTerm, setSearchTerm] = useState('');
    const [positionFilter, setPositionFilter] = useState<string>('all');
    const [statusFilter, setStatusFilter] = useState<
        'all' | 'active' | 'inactive'
    >('all');
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [editId, setEditId] = useState<number | null>(null);
    const [form, setForm] = useState<FormState>(INITIAL_FORM);
    const [error, setError] = useState<string | null>(null);
    const [deleteTarget, setDeleteTarget] = useState<SewingStaffRow | null>(
        null,
    );
    const [deleteError, setDeleteError] = useState<string | null>(null);

    // A position switched off is still offered when somebody is already filed
    // under it, so editing them does not silently move them off it.
    const positionOptions = useMemo(
        () =>
            positions.filter(
                (position) =>
                    position.is_active ||
                    rows.some((row) => row.sewing_position_id === position.id),
            ),
        [positions, rows],
    );

    const filteredRows = useMemo(() => {
        const keyword = searchTerm.trim().toLowerCase();

        return rows.filter((row) => {
            const matchesSearch =
                keyword.length === 0 ||
                row.name.toLowerCase().includes(keyword) ||
                (row.position_name ?? '').toLowerCase().includes(keyword);
            const matchesPosition =
                positionFilter === 'all' ||
                (positionFilter === NO_POSITION
                    ? row.sewing_position_id === null
                    : String(row.sewing_position_id) === positionFilter);
            const matchesStatus =
                statusFilter === 'all' ||
                (statusFilter === 'active' && row.is_active) ||
                (statusFilter === 'inactive' && !row.is_active);

            return matchesSearch && matchesPosition && matchesStatus;
        });
    }, [rows, searchTerm, positionFilter, statusFilter]);

    const openCreateModal = () => {
        setEditId(null);
        setForm(INITIAL_FORM);
        setError(null);
        setIsModalOpen(true);
    };

    const openEditModal = (row: SewingStaffRow) => {
        setEditId(row.id);
        setForm({
            name: row.name,
            sewing_position_id:
                row.sewing_position_id === null
                    ? NO_POSITION
                    : String(row.sewing_position_id),
            is_active: row.is_active,
        });
        setError(null);
        setIsModalOpen(true);
    };

    const send = async (
        url: string,
        method: 'POST' | 'PUT' | 'DELETE',
        payload?: Record<string, unknown>,
    ) => {
        const response = await fetch(url, {
            method,
            headers: {
                ...(payload ? { 'Content-Type': 'application/json' } : {}),
                'X-CSRF-TOKEN': csrfToken(),
                Accept: 'application/json',
            },
            ...(payload ? { body: JSON.stringify(payload) } : {}),
        });

        const body = (await response.json().catch(() => null)) as {
            message?: string;
            errors?: Record<string, string[]>;
            rows?: SewingStaffRow[];
        } | null;

        return { response, body };
    };

    const firstError = (
        body: {
            message?: string;
            errors?: Record<string, string[]>;
        } | null,
    ): string | null =>
        Object.values(body?.errors ?? {})[0]?.[0] ?? body?.message ?? null;

    const payloadFrom = (state: FormState) => ({
        name: state.name.trim(),
        sewing_position_id:
            state.sewing_position_id === NO_POSITION
                ? null
                : Number(state.sewing_position_id),
        is_active: state.is_active,
    });

    const saveForm = async () => {
        const payload = payloadFrom(form);

        if (!payload.name) {
            setError('กรุณากรอกชื่อพนักงาน');

            return;
        }

        const { response, body } = await send(
            editId === null
                ? '/settings/data/sewing-staff'
                : `/settings/data/sewing-staff/${editId}`,
            editId === null ? 'POST' : 'PUT',
            payload,
        );

        if (!response.ok) {
            setError(firstError(body) ?? 'บันทึกข้อมูลไม่สำเร็จ');

            return;
        }

        if (Array.isArray(body?.rows)) {
            setRows(body.rows);
        }

        setIsModalOpen(false);
        setForm(INITIAL_FORM);
        setEditId(null);
    };

    const toggleActive = async (row: SewingStaffRow) => {
        const { response, body } = await send(
            `/settings/data/sewing-staff/${row.id}`,
            'PUT',
            {
                name: row.name,
                sewing_position_id: row.sewing_position_id,
                is_active: !row.is_active,
            },
        );

        if (response.ok && Array.isArray(body?.rows)) {
            setRows(body.rows);
        }
    };

    const confirmDelete = async () => {
        if (deleteTarget === null) {
            return;
        }

        const { response, body } = await send(
            `/settings/data/sewing-staff/${deleteTarget.id}`,
            'DELETE',
        );

        if (!response.ok) {
            setDeleteError(firstError(body) ?? 'ลบข้อมูลไม่สำเร็จ');

            return;
        }

        if (Array.isArray(body?.rows)) {
            setRows(body.rows);
        }

        setDeleteTarget(null);
        setDeleteError(null);
    };

    return (
        <>
            <Head title="พนักงานตัดเย็บ" />

            <div className="flex h-full flex-1 flex-col gap-4 p-4 md:gap-6 md:p-6">
                <section className="rounded-2xl border border-slate-200 bg-gradient-to-r from-slate-50 to-white p-5 shadow-sm md:p-6">
                    <div className="flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
                        <div>
                            <p className="text-xs font-semibold tracking-[0.12em] text-slate-500 uppercase">
                                Sewing Staff Master
                            </p>
                            <h1 className="mt-2 text-2xl font-semibold text-slate-900">
                                พนักงานตัดเย็บ
                            </h1>
                            <p className="mt-2 text-sm text-slate-600">
                                รายชื่อคนที่รับค่าแรงรายชิ้น แยกจากผู้ใช้งานระบบ
                            </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                            <Button asChild variant="outline">
                                <Link href="/settings/data/sewing-positions">
                                    จัดการตำแหน่ง
                                </Link>
                            </Button>
                            <Button onClick={openCreateModal} className="gap-2">
                                <Plus className="size-4" />
                                เพิ่มพนักงาน
                            </Button>
                        </div>
                    </div>
                </section>

                <section className="flex-1 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
                    <div className="flex flex-col gap-3 border-b border-slate-200 px-4 py-4 md:px-5">
                        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                            <div>
                                <h2 className="text-base font-semibold text-slate-900">
                                    รายชื่อพนักงาน
                                </h2>
                                <p className="text-sm text-slate-500">
                                    ทั้งหมด {filteredRows.length} คน
                                </p>
                            </div>

                            <div className="flex w-full flex-col gap-3 md:w-auto md:flex-row">
                                <div className="relative min-w-0 md:w-72">
                                    <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" />
                                    <Input
                                        value={searchTerm}
                                        onChange={(event) =>
                                            setSearchTerm(event.target.value)
                                        }
                                        placeholder="ค้นหาชื่อหรือตำแหน่ง"
                                        className="bg-white pl-9"
                                    />
                                </div>

                                <Select
                                    value={positionFilter}
                                    onValueChange={setPositionFilter}
                                >
                                    <SelectTrigger className="w-full bg-white md:w-[180px]">
                                        <SelectValue placeholder="ตำแหน่ง" />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="all">
                                            ทุกตำแหน่ง
                                        </SelectItem>
                                        {positionOptions.map((position) => (
                                            <SelectItem
                                                key={position.id}
                                                value={String(position.id)}
                                            >
                                                {position.name}
                                            </SelectItem>
                                        ))}
                                        <SelectItem value={NO_POSITION}>
                                            ยังไม่ระบุตำแหน่ง
                                        </SelectItem>
                                    </SelectContent>
                                </Select>

                                <Select
                                    value={statusFilter}
                                    onValueChange={(
                                        value: 'all' | 'active' | 'inactive',
                                    ) => setStatusFilter(value)}
                                >
                                    <SelectTrigger className="w-full bg-white md:w-[160px]">
                                        <SelectValue placeholder="สถานะ" />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="all">
                                            ทุกสถานะ
                                        </SelectItem>
                                        <SelectItem value="active">
                                            เปิดใช้งาน
                                        </SelectItem>
                                        <SelectItem value="inactive">
                                            ปิดใช้งาน
                                        </SelectItem>
                                    </SelectContent>
                                </Select>
                            </div>
                        </div>
                    </div>

                    <div className="overflow-x-auto">
                        <table className="w-full min-w-[820px] table-fixed divide-y divide-slate-200 text-sm">
                            <thead className="bg-slate-50">
                                <tr>
                                    <th className="px-4 py-3 text-left font-semibold text-slate-700">
                                        ชื่อพนักงาน
                                    </th>
                                    <th className="w-[200px] px-4 py-3 text-left font-semibold text-slate-700">
                                        ตำแหน่ง
                                    </th>
                                    <th className="w-[160px] px-4 py-3 text-left font-semibold text-slate-700">
                                        สถานะ
                                    </th>
                                    <th className="w-[210px] px-4 py-3 text-left font-semibold text-slate-700">
                                        จัดการ
                                    </th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                                {filteredRows.length === 0 ? (
                                    <tr>
                                        <td
                                            className="px-4 py-10 text-center text-slate-500"
                                            colSpan={4}
                                        >
                                            {rows.length === 0
                                                ? 'ยังไม่มีพนักงาน กด “เพิ่มพนักงาน” เพื่อเริ่ม'
                                                : 'ไม่พบพนักงานตามเงื่อนไข'}
                                        </td>
                                    </tr>
                                ) : (
                                    filteredRows.map((row) => (
                                        <tr
                                            key={row.id}
                                            className="hover:bg-slate-50/60"
                                        >
                                            <td className="px-4 py-3 text-base leading-snug font-semibold text-slate-900">
                                                {row.name}
                                            </td>
                                            <td className="px-4 py-3">
                                                {row.position_name ? (
                                                    <span className="inline-flex items-center rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700 ring-1 ring-slate-200">
                                                        {row.position_name}
                                                    </span>
                                                ) : (
                                                    <span className="text-slate-400">
                                                        ยังไม่ระบุ
                                                    </span>
                                                )}
                                            </td>
                                            <td className="px-4 py-3">
                                                <Button
                                                    variant={
                                                        row.is_active
                                                            ? 'default'
                                                            : 'outline'
                                                    }
                                                    size="sm"
                                                    onClick={() =>
                                                        toggleActive(row)
                                                    }
                                                    className="gap-1"
                                                >
                                                    <Power className="size-4" />
                                                    {row.is_active
                                                        ? 'เปิดใช้งาน'
                                                        : 'ปิดใช้งาน'}
                                                </Button>
                                            </td>
                                            <td className="px-4 py-3">
                                                <div className="flex items-center gap-2">
                                                    <Button
                                                        variant="outline"
                                                        size="sm"
                                                        onClick={() =>
                                                            openEditModal(row)
                                                        }
                                                        className="gap-1"
                                                    >
                                                        <Pencil className="size-4" />
                                                        แก้ไข
                                                    </Button>
                                                    <Button
                                                        variant="destructive"
                                                        size="sm"
                                                        onClick={() => {
                                                            setDeleteTarget(
                                                                row,
                                                            );
                                                            setDeleteError(
                                                                null,
                                                            );
                                                        }}
                                                        className="gap-1"
                                                    >
                                                        <Trash2 className="size-4" />
                                                        ลบ
                                                    </Button>
                                                </div>
                                            </td>
                                        </tr>
                                    ))
                                )}
                            </tbody>
                        </table>
                    </div>
                </section>
            </div>

            <Dialog open={isModalOpen} onOpenChange={setIsModalOpen}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>
                            {editId === null ? 'เพิ่มพนักงาน' : 'แก้ไขพนักงาน'}
                        </DialogTitle>
                        <DialogDescription>
                            ชื่อที่หน้างานใช้เรียกจริง
                            จะไปแสดงในช่องผู้ทำและในรายงานค่าแรง
                        </DialogDescription>
                    </DialogHeader>

                    <div className="grid gap-3">
                        <div className="space-y-1">
                            <label
                                htmlFor="staff_name"
                                className="text-sm font-medium text-slate-700"
                            >
                                ชื่อพนักงาน
                            </label>
                            <Input
                                id="staff_name"
                                value={form.name}
                                onChange={(event) =>
                                    setForm((prev) => ({
                                        ...prev,
                                        name: event.target.value,
                                    }))
                                }
                                placeholder="เช่น สมชาย"
                            />
                        </div>

                        <div className="space-y-1">
                            <label className="text-sm font-medium text-slate-700">
                                ตำแหน่ง
                            </label>
                            {positionOptions.length === 0 ? (
                                <p className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-600">
                                    ยังไม่มีตำแหน่งให้เลือก —{' '}
                                    <Link
                                        href="/settings/data/sewing-positions"
                                        className="font-semibold text-slate-900 underline underline-offset-2"
                                    >
                                        เพิ่มตำแหน่งก่อน
                                    </Link>{' '}
                                    หรือบันทึกไว้ก่อนแล้วมาใส่ทีหลังก็ได้
                                </p>
                            ) : (
                                <Select
                                    value={form.sewing_position_id}
                                    onValueChange={(value) =>
                                        setForm((prev) => ({
                                            ...prev,
                                            sewing_position_id: value,
                                        }))
                                    }
                                >
                                    <SelectTrigger>
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value={NO_POSITION}>
                                            ยังไม่ระบุ
                                        </SelectItem>
                                        {positionOptions.map((position) => (
                                            <SelectItem
                                                key={position.id}
                                                value={String(position.id)}
                                            >
                                                {position.name}
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            )}
                        </div>

                        <div className="space-y-1">
                            <label className="text-sm font-medium text-slate-700">
                                สถานะ
                            </label>
                            <Select
                                value={form.is_active ? 'active' : 'inactive'}
                                onValueChange={(value: 'active' | 'inactive') =>
                                    setForm((prev) => ({
                                        ...prev,
                                        is_active: value === 'active',
                                    }))
                                }
                            >
                                <SelectTrigger>
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="active">
                                        เปิดใช้งาน
                                    </SelectItem>
                                    <SelectItem value="inactive">
                                        ปิดใช้งาน
                                    </SelectItem>
                                </SelectContent>
                            </Select>
                        </div>

                        {error ? (
                            <p className="text-sm text-red-600">{error}</p>
                        ) : null}
                    </div>

                    <DialogFooter>
                        <Button
                            variant="outline"
                            onClick={() => setIsModalOpen(false)}
                        >
                            ยกเลิก
                        </Button>
                        <Button onClick={saveForm}>บันทึก</Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            <Dialog
                open={deleteTarget !== null}
                onOpenChange={(open) => {
                    if (!open) {
                        setDeleteTarget(null);
                        setDeleteError(null);
                    }
                }}
            >
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>
                            ลบพนักงาน {deleteTarget?.name}
                        </DialogTitle>
                        <DialogDescription>
                            ลบแล้วกู้คืนไม่ได้ ถ้าเขาแค่หยุดทำงานชั่วคราว
                            ให้ปิดการใช้งานแทน
                        </DialogDescription>
                    </DialogHeader>

                    {deleteError ? (
                        <p className="text-sm text-red-600">{deleteError}</p>
                    ) : null}

                    <DialogFooter>
                        <Button
                            variant="outline"
                            onClick={() => {
                                setDeleteTarget(null);
                                setDeleteError(null);
                            }}
                        >
                            ยกเลิก
                        </Button>
                        <Button variant="destructive" onClick={confirmDelete}>
                            ลบ
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </>
    );
}

SewingStaffPage.layout = () => ({
    breadcrumbs: [
        {
            title: 'พนักงานตัดเย็บ',
            href: '/settings/data/sewing-staff',
        },
    ],
});
