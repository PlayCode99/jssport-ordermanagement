<?php

declare(strict_types=1);

namespace App\Http\Requests;

use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

/** Somebody who cuts and sews, and is paid for it by the piece. */
class StoreSewingStaffRequest extends FormRequest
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
            // Unique, because this list exists to attribute money: two rows
            // reading the same name make a wage report impossible to check.
            'name' => ['required', 'string', 'max:150', Rule::unique('sewing_staff', 'name')],
            'sewing_position_id' => ['nullable', 'integer', 'exists:sewing_positions,id'],
            'display_order' => ['nullable', 'integer', 'min:0', 'max:9999'],
            'is_active' => ['sometimes', 'boolean'],
        ];
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return [
            'name.required' => 'กรุณากรอกชื่อพนักงาน',
            'name.unique' => 'มีพนักงานชื่อนี้อยู่แล้ว ถ้าเป็นคนละคน ให้เติมคำเรียกที่หน้างานใช้จริง',
            'sewing_position_id.exists' => 'ไม่พบตำแหน่งที่เลือก',
        ];
    }
}
