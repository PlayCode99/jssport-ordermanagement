/**
 * The shapes the wage screen reads and posts.
 *
 * No money is ever posted back. The browser sends ticks and names; every
 * figure is worked out on the server from the bill's own costing, so a number
 * typed here can never become a payment.
 */
export type WageStatus = 'pending' | 'completed';

export type WageListRow = {
    order_id: number;
    order_code: string;
    job_name: string;
    customer_name: string;
    branch_name: string;
    /** The day ห้องตรวจสอบ passed the bill — the date the wage round is cut on. */
    qc_completed_at: string | null;
    status: WageStatus;
    total_wage: number;
    completed_at: string | null;
};

export type WageItem = {
    /** `{garment}_{tier}_{length}` — the production sheet this step is on. */
    sheet_key: string;
    sheet_label: string;
    operation_name: string;
    unit_price: number;
    quantity: number;
    /** unit_price x quantity: what the step is worth before it is shared out. */
    total_wage: number;
    is_done: boolean;
    /** Typed in on this sheet because the rate card had no name for the work. */
    is_manual: boolean;
    staff_ids: number[];
};

export type WageStaffOption = {
    id: number;
    name: string;
    position_name: string | null;
    is_active: boolean;
};

export type WageRevision = {
    id: number;
    user_name: string;
    total_before: number;
    total_after: number;
    changes: string[];
    created_at: string | null;
};

export type WageDetail = {
    order: {
        id: number;
        order_code: string;
        job_name: string;
        customer_name: string;
        branch_name: string;
        due_date: string | null;
    };
    status: WageStatus;
    completed_at: string | null;
    completed_by: string | null;
    items: WageItem[];
    staff: WageStaffOption[];
    revisions: WageRevision[];
};

/** One production sheet's worth of steps, which is how the floor reads them. */
export type WageSheet = {
    key: string;
    label: string;
    items: WageItem[];
};

export function groupBySheet(items: WageItem[]): WageSheet[] {
    const sheets: WageSheet[] = [];

    for (const item of items) {
        const existing = sheets.find((sheet) => sheet.key === item.sheet_key);

        if (existing) {
            existing.items.push(item);

            continue;
        }

        sheets.push({
            key: item.sheet_key,
            label: item.sheet_label,
            items: [item],
        });
    }

    return sheets;
}

/**
 * What the bill pays out as ticked right now.
 *
 * Only a step that was done AND has somebody against it counts: a step with
 * nobody named has no one to pay, and counting it would promise money the
 * report could never attribute.
 */
export function wageTotal(items: WageItem[]): number {
    return items.reduce(
        (sum, item) =>
            item.is_done && item.staff_ids.length > 0
                ? sum + item.total_wage
                : sum,
        0,
    );
}

/** Steps ticked but left without a name — the one thing that loses money. */
export function unassignedCount(items: WageItem[]): number {
    return items.filter((item) => item.is_done && item.staff_ids.length === 0)
        .length;
}

export function formatMoney(value: number): string {
    return value.toLocaleString('th-TH', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
    });
}
