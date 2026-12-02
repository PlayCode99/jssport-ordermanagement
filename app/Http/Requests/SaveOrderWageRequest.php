<?php

declare(strict_types=1);

namespace App\Http\Requests;

use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Foundation\Http\FormRequest;

/**
 * What came back off the floor: which steps were done, and whose hands.
 *
 * No money is accepted. Rates and quantities come from the bill's own
 * costing, so a figure typed into the browser can never become a payment.
 */
class SaveOrderWageRequest extends FormRequest
{
    public function authorize(): bool
    {
        return (bool) $this->user();
    }

    /**
     * @return array<string, ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        return [
            'items' => ['present', 'array'],
            'items.*.sheet_key' => ['required', 'string', 'max:60'],
            'items.*.operation_name' => ['required', 'string', 'max:255'],
            'items.*.is_done' => ['required', 'boolean'],
            'items.*.staff_ids' => ['present', 'array'],
            'items.*.staff_ids.*' => ['integer', 'exists:sewing_staff,id'],
            // A step somebody typed in, because the rate card did not list
            // the work. Its name, sheet and rate come from the form — the
            // costing has nothing to say about it — so those are the only
            // fields on this screen that are taken at their word, and only
            // for a step flagged as typed.
            'items.*.is_manual' => ['sometimes', 'boolean'],
            'items.*.sheet_label' => ['sometimes', 'nullable', 'string', 'max:255'],
            'items.*.unit_price' => ['sometimes', 'nullable', 'numeric', 'min:0', 'max:999999'],
            'items.*.quantity' => ['sometimes', 'nullable', 'integer', 'min:0', 'max:999999'],
            // False keeps it รอคำนวนบิล so half-read work survives being
            // walked away from; true closes it at เสร็จสิ้น.
            'complete' => ['required', 'boolean'],
        ];
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return [
            'items.*.staff_ids.*.exists' => 'ไม่พบพนักงานที่เลือก',
        ];
    }
}
