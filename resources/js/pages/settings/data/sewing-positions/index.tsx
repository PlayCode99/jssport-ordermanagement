import { Head } from '@inertiajs/react';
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
 * What the floor calls a sewing hand's job — ช่างเย็บ, ช่างตัด, ช่างปัก.
 *
 * A label and nothing more: it does not decide who may be put against which
 * item on a bill. It is here so a wage report can be read and grouped.
 */
type SewingPositionRow = {
    id: number;
    name: string;
    display_order: number;
    is_active: boolean;
    /** How many people are filed under it, which is what makes a delete a decision. */
    staff_count: number;
};

type PageProps = {
    rows: SewingPositionRow[];
};

type FormState = {
    name: string;
    is_active: boolean;
};

const INITIAL_FORM: FormState = { name: '', is_active: true };

function csrfToken(): string {
    return (
        document
            .querySelector('meta[name="csrf-token"]')
            ?.getAttribute('content') ?? ''
    );
}

export default function SewingPositionsPage({ rows: initialRows }: PageProps) {
    const [rows, setRows] = useState<SewingPositionRow[]>(initialRows);
    const [searchTerm, setSearchTerm] = useState('');
    const [statusFilter, setStatusFilter] = useState<
        'all' | 'active' | 'inactive'
    >('all');
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [editId, setEditId] = useState<number | null>(null);
    const [form, setForm] = useState<FormState>(INITIAL_FORM);
    const [error, setError] = useState<string | null>(null);
    const [deleteTarget, setDeleteTarget] = useState<SewingPositionRow | null>(
        null,
    );
    const [deleteError, setDeleteError] = useState<string | null>(null);

    const filteredRows = useMemo(() => {
        const keyword = searchTerm.trim().toLowerCase();

        return rows.filter((row) => {
            const matchesSearch =
                keyword.length === 0 ||
                row.name.toLowerCase().includes(keyword);
            const matchesStatus =
                statusFilter === 'all' ||
                (statusFilter === 'active' && row.is_active) ||
                (statusFilter === 'inactive' && !row.is_active);

            return matchesSearch && matchesStatus;
        });
    }, [rows, searchTerm, statusFilter]);

    const openCreateModal = () => {
        setEditId(null);
        setForm(INITIAL_FORM);
        setError(null);
        setIsModalOpen(true);
    };

    const openEditModal = (row: SewingPositionRow) => {
        setEditId(row.id);
        setForm({ name: row.name, is_active: row.is_active });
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
            rows?: SewingPositionRow[];
        } | null;

        return { response, body };
    };

    /** The first thing the server objected to, in its own words. */
    const firstError = (
        body: {
            message?: string;
            errors?: Record<string, string[]>;
        } | null,
    ): string | null =>
        Object.values(body?.errors ?? {})[0]?.[0] ?? body?.message ?? null;

    const saveForm = async () => {
        const name = form.name.trim();

        if (!name) {
            setError('กรุณากรอกชื่อตำแหน่ง');

            return;
        }

        const { response, body } = await send(
            editId === null
                ? '/settings/data/sewing-positions'
                : `/settings/data/sewing-positions/${editId}`,
            editId === null ? 'POST' : 'PUT',
            { name, is_active: form.is_active },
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

    const toggleActive = async (row: SewingPositionRow) => {
        const { response, body } = await send(
            `/settings/data/sewing-positions/${row.id}`,
            'PUT',
            { name: row.name, is_active: !row.is_active },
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
            `/settings/data/sewing-positions/${deleteTarget.id}`,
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
            <Head title="ตำแหน่งพนักงานตัดเย็บ" />

            <div className="flex h-full flex-1 flex-col gap-4 p-4 md:gap-6 md:p-6">
                <section className="rounded-2xl border border-slate-200 bg-gradient-to-r from-slate-50 to-white p-5 shadow-sm md:p-6">
                    <div className="flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
                        <div>
                            <p className="text-xs font-semibold tracking-[0.12em] text-slate-500 uppercase">
                                Sewing Position Master
                            </p>
                            <h1 className="mt-2 text-2xl font-semibold text-slate-900">
                                ตำแหน่งพนักงานตัดเย็บ
                            </h1>
                            <p className="mt-2 text-sm text-slate-600">
                                ใช้จัดกลุ่มในรายงานค่าแรง
                                ไม่ได้จำกัดว่าใครทำรายการไหนได้
                            </p>
                        </div>

                        <Button onClick={openCreateModal} className="gap-2">
                            <Plus className="size-4" />
                            เพิ่มตำแหน่ง
                        </Button>
                    </div>
                </section>

                <section className="flex-1 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
                    <div className="flex flex-col gap-3 border-b border-slate-200 px-4 py-4 md:flex-row md:items-center md:justify-between md:px-5">
                        <div>
                            <h2 className="text-base font-semibold text-slate-900">
                                รายการตำแหน่ง
                            </h2>
                            <p className="text-sm text-slate-500">
                                ทั้งหมด {filteredRows.length} รายการ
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
                                    placeholder="ค้นหาชื่อตำแหน่ง"
                                    className="bg-white pl-9"
                                />
                            </div>

                            <Select
                                value={statusFilter}
                                onValueChange={(
                                    value: 'all' | 'active' | 'inactive',
                                ) => setStatusFilter(value)}
                            >
                                <SelectTrigger className="w-full bg-white md:w-[170px]">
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

                    <div className="overflow-x-auto">
                        <table className="w-full min-w-[760px] table-fixed divide-y divide-slate-200 text-sm">
                            <thead className="bg-slate-50">
                                <tr>
                                    <th className="px-4 py-3 text-left font-semibold text-slate-700">
                                        ตำแหน่ง
                                    </th>
                                    <th className="w-[130px] px-4 py-3 text-left font-semibold text-slate-700">
                                        พนักงาน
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
                                                ? 'ยังไม่มีตำแหน่ง กด “เพิ่มตำแหน่ง” เพื่อเริ่ม'
                                                : 'ไม่พบตำแหน่งตามเงื่อนไข'}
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
                                            <td className="px-4 py-3 text-slate-600">
                                                {row.staff_count > 0
                                                    ? `${row.staff_count} คน`
                                                    : '—'}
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
                            {editId === null ? 'เพิ่มตำแหน่ง' : 'แก้ไขตำแหน่ง'}
                        </DialogTitle>
                        <DialogDescription>
                            ชื่อที่หน้างานใช้เรียกจริง จะไปแสดงในรายงานค่าแรง
                        </DialogDescription>
                    </DialogHeader>

                    <div className="grid gap-3">
                        <div className="space-y-1">
                            <label
                                htmlFor="position_name"
                                className="text-sm font-medium text-slate-700"
                            >
                                ชื่อตำแหน่ง
                            </label>
                            <Input
                                id="position_name"
                                value={form.name}
                                onChange={(event) =>
                                    setForm((prev) => ({
                                        ...prev,
                                        name: event.target.value,
                                    }))
                                }
                                placeholder="เช่น ช่างเย็บ"
                            />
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
                            ลบตำแหน่ง {deleteTarget?.name}
                        </DialogTitle>
                        <DialogDescription>
                            {deleteTarget && deleteTarget.staff_count > 0
                                ? `ตำแหน่งนี้ถูกใช้อยู่ — มีพนักงาน ${deleteTarget.staff_count} คน ย้ายตำแหน่งพนักงานก่อน หรือปิดการใช้งานแทน`
                                : 'ยังไม่มีพนักงานอยู่ในตำแหน่งนี้ ลบแล้วกู้คืนไม่ได้'}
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

SewingPositionsPage.layout = () => ({
    breadcrumbs: [
        {
            title: 'ตำแหน่งพนักงานตัดเย็บ',
            href: '/settings/data/sewing-positions',
        },
    ],
});
