<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * One step of work on one production sheet, and whether it was done.
 *
 * Name, price and quantity are written down here rather than read back from
 * the rate card. The card is already snapshotted per order, so these rarely
 * move — but a wage record is what somebody was paid on, and it has to be
 * readable years later without depending on any other table still saying the
 * same thing.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('order_wage_items', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('order_wage_calculation_id')
                ->constrained('order_wage_calculations')
                ->cascadeOnDelete();
            // `{garment}_{tier}_{length}` — the same name the table, its spec,
            // its artwork and its production sheet all go by.
            $table->string('sheet_key', 60);
            $table->string('sheet_label');
            $table->string('operation_name');
            /** The child or adult rate, whichever this sheet is costed at. */
            $table->decimal('unit_price', 10, 2);
            $table->unsignedInteger('quantity');
            /** unit_price x quantity, kept so a total never has to be re-derived. */
            $table->decimal('total_wage', 12, 2);
            $table->boolean('is_done')->default(false);
            $table->unsignedSmallInteger('display_order')->default(0);
            $table->timestamps();

            // One row per step per sheet: ticking the same step twice is not
            // a thing that can happen.
            $table->unique(
                ['order_wage_calculation_id', 'sheet_key', 'operation_name'],
                'order_wage_items_unique_step',
            );
            $table->index(['order_wage_calculation_id', 'display_order']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('order_wage_items');
    }
};
