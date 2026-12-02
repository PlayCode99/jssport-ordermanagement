<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Every time a closed wage reading is opened again and changed.
 *
 * A bill can be corrected after it is finished — a step ticked that was not
 * done, the wrong name against a step — because those mistakes are found
 * after the fact. What cannot happen is money quietly moving between people
 * with no record of who moved it, so each correction is written down beside
 * the figure it changed.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('order_wage_revisions', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('order_wage_calculation_id')
                ->constrained('order_wage_calculations')
                ->cascadeOnDelete();
            $table->foreignId('user_id')->nullable()->constrained('users')->nullOnDelete();
            $table->decimal('total_before', 12, 2);
            $table->decimal('total_after', 12, 2);
            /** The steps whose tick or whose people changed, in words. */
            $table->json('changes');
            $table->timestamps();

            $table->index(['order_wage_calculation_id', 'created_at']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('order_wage_revisions');
    }
};
