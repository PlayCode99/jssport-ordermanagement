<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Who did a step, and what their share of it came to.
 *
 * The production sheet had two columns for this — ผู้ทำ1 and ผู้ทำ2 — so more
 * than one pair of hands on one step is normal, and the money is split evenly
 * between them. The share is written down rather than divided again on
 * reading, so a report adds up to the same figure however many people were on
 * the step and however the division rounded.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('order_wage_item_staff', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('order_wage_item_id')
                ->constrained('order_wage_items')
                ->cascadeOnDelete();
            // restrictOnDelete: this is what stops a sewing hand being removed
            // once there is money recorded against them. Their name stays
            // reachable, so an old payroll still reads correctly.
            $table->foreignId('sewing_staff_id')
                ->constrained('sewing_staff')
                ->restrictOnDelete();
            $table->decimal('share_amount', 12, 2);
            $table->timestamps();

            $table->unique(['order_wage_item_id', 'sewing_staff_id'], 'order_wage_item_staff_unique');
            $table->index('sewing_staff_id');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('order_wage_item_staff');
    }
};
