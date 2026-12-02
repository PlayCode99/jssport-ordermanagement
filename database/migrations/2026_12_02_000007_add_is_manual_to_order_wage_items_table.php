<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * A step somebody typed in on the wage sheet, rather than one the costing
 * produced.
 *
 * The rate card is never complete: a shop finds work on a bill that nobody
 * had priced — an alteration, a repair, something the garment type's card
 * does not list. Without a way to add it, that work is simply not paid.
 *
 * It is marked so it can be told apart, because a typed step is the one kind
 * the costing cannot vouch for: it is not rebuilt from the bill while the
 * reading is still open, and it belongs to this bill alone. Pricing the work
 * properly for every future bill is still a job for the rate card.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('order_wage_items', function (Blueprint $table): void {
            $table->boolean('is_manual')->default(false)->after('is_done');
        });
    }

    public function down(): void
    {
        Schema::table('order_wage_items', function (Blueprint $table): void {
            $table->dropColumn('is_manual');
        });
    }
};
