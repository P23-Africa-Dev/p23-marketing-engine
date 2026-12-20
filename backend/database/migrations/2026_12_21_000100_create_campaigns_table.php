<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Marketing campaigns (/campaigns). A campaign is identified in traffic by its
 * utm_campaign value; budget and spend are entered by the team, everything
 * else (sessions, leads, won deals, revenue) is measured.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('campaigns', function (Blueprint $t) {
            $t->id();
            $t->unsignedBigInteger('organization_id')->index();
            $t->string('name', 150);
            $t->string('utm_campaign', 150);
            $t->string('engine', 40)->nullable();
            $t->string('channel', 40)->nullable();
            $t->decimal('budget_gbp', 12, 2)->default(0);
            $t->decimal('spend_gbp', 12, 2)->default(0);
            $t->date('starts_on')->nullable();
            $t->date('ends_on')->nullable();
            $t->boolean('paused')->default(false);
            $t->foreignId('owner_id')->nullable()->constrained('users')->nullOnDelete();
            $t->text('notes')->nullable();
            $t->timestamps();
            $t->unique(['organization_id', 'utm_campaign']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('campaigns');
    }
};
