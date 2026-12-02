<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * The people who cut and sew, by name.
 *
 * Separate from `users`: a sewing hand is paid by the piece and most of them
 * never sign in to anything, so tying wages to a login would mean creating an
 * account for every one of them. The existing *_teams tables are a team name
 * on a routing, which is a different thing again — a team is who a job went
 * to, this is who to pay.
 *
 * The name is unique because this list exists to attribute money. Two rows
 * both reading "สมชาย" make a wage report impossible to check, so a shop with
 * two of them writes the second one down by what the floor actually calls
 * them.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('sewing_staff', function (Blueprint $table): void {
            $table->id();
            $table->string('name', 150)->unique();
            // Nullable: a new hand can be entered before anyone decides what
            // to call their job. restrictOnDelete, because a position with
            // people under it is not something to remove by accident.
            $table->foreignId('sewing_position_id')
                ->nullable()
                ->constrained('sewing_positions')
                ->restrictOnDelete();
            $table->unsignedSmallInteger('display_order')->default(0);
            $table->boolean('is_active')->default(true);
            $table->timestamps();

            $table->index(['is_active', 'display_order']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('sewing_staff');
    }
};
