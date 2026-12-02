<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * What a sewing hand is called on the floor — ช่างเย็บ, ช่างตัด, ช่างปัก.
 *
 * A label and nothing more: it does not decide what anybody is allowed to do,
 * it is there so a wage report can be read and grouped by the kind of work a
 * person does. Anyone can be put against any item on a bill.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('sewing_positions', function (Blueprint $table): void {
            $table->id();
            $table->string('name', 100)->unique();
            $table->unsignedSmallInteger('display_order')->default(0);
            $table->boolean('is_active')->default(true);
            $table->timestamps();

            $table->index(['display_order', 'id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('sewing_positions');
    }
};
