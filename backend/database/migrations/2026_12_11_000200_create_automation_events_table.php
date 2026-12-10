<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Outbox of trigger events for Email Automation (and the owner-reminder
 * fallback until it ships). Producers dedupe on dedupe_key so nightly jobs
 * never enroll the same customer twice; consumers set consumed_at.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('automation_events', function (Blueprint $table) {
            $table->id();
            $table->foreignId('organization_id')->constrained()->cascadeOnDelete();
            $table->string('type', 60);
            $table->string('subject_type', 40);
            $table->unsignedBigInteger('subject_id');
            $table->string('engine', 40)->nullable();
            $table->json('payload')->nullable();
            $table->string('dedupe_key')->unique();
            $table->timestamp('occurred_at');
            $table->timestamp('consumed_at')->nullable();
            $table->string('consumed_by', 60)->nullable();
            $table->timestamps();

            $table->index(['organization_id', 'type', 'consumed_at']);
            $table->index(['subject_type', 'subject_id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('automation_events');
    }
};
