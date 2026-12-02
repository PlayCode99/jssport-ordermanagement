<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * What a bill actually paid out in piecework, as opposed to what it was
 * costed at.
 *
 * The production sheet has always printed a rate per step and a total, but
 * nobody recorded which of those steps were really carried out or by whom —
 * the sheet left two blank columns to write names in by hand. This is where
 * that reading is kept once it comes back off the floor.
 *
 * It is a track of its own, deliberately: an order goes QC → จัดส่ง → เสร็จสิ้น
 * exactly as before, and nothing here holds a parcel up. A customer should
 * not wait on payroll.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('order_wage_calculations', function (Blueprint $table): void {
            $table->id();
            // One reading per bill. Deleting the bill takes its wage record
            // with it, because the record describes that bill and nothing else.
            $table->foreignId('order_id')->unique()->constrained('orders')->cascadeOnDelete();
            // 'pending'  — รอคำนวนบิล, the figures still follow the rate card
            // 'completed' — เสร็จสิ้น, the figures are frozen as stored
            $table->string('status', 20)->default('pending')->index();
            $table->decimal('total_wage', 12, 2)->default(0);
            $table->timestamp('completed_at')->nullable()->index();
            $table->foreignId('completed_by_user_id')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('order_wage_calculations');
    }
};
