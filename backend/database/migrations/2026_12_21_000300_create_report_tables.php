<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Reports (/reports): saved report definitions, optionally emailed on a
 * schedule, and the history of every report generated (with its CSV file).
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('saved_reports', function (Blueprint $t) {
            $t->id();
            $t->unsignedBigInteger('organization_id')->index();
            $t->string('name', 150);
            $t->string('kind', 30);
            $t->string('range', 8);
            $t->json('options')->nullable();
            // none | weekly | monthly
            $t->string('schedule', 10)->default('none');
            $t->unsignedTinyInteger('schedule_day')->nullable();
            $t->unsignedTinyInteger('schedule_hour')->default(8);
            $t->json('recipients')->nullable();
            $t->foreignId('owner_user_id')->nullable()->constrained('users')->nullOnDelete();
            $t->timestamp('next_run_at')->nullable()->index();
            $t->timestamp('last_run_at')->nullable();
            $t->timestamps();
        });

        Schema::create('report_runs', function (Blueprint $t) {
            $t->id();
            $t->unsignedBigInteger('organization_id')->index();
            $t->foreignId('saved_report_id')->nullable()->constrained()->nullOnDelete();
            $t->string('name', 150);
            $t->string('kind', 30);
            $t->string('range', 8);
            // manual | schedule
            $t->string('trigger', 10);
            // ready | failed | expired
            $t->string('status', 10);
            $t->string('file_path')->nullable();
            $t->string('filename')->nullable();
            $t->unsignedInteger('bytes')->default(0);
            $t->json('emailed_to')->nullable();
            $t->string('error', 300)->nullable();
            $t->foreignId('user_id')->nullable()->constrained()->nullOnDelete();
            $t->timestamps();
            $t->index(['organization_id', 'created_at']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('report_runs');
        Schema::dropIfExists('saved_reports');
    }
};
