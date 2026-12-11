<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Duplicate Review Queue: pairs of real CRM leads that share an email or
 * phone. The older lead is the existing record, the newer one the incoming
 * submission. One row per pair, so a resolved pair never comes back.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('crm_duplicate_reviews', function (Blueprint $table) {
            $table->id();
            $table->foreignId('organization_id')->constrained()->cascadeOnDelete();
            $table->foreignId('existing_lead_id')->constrained('crm_leads')->cascadeOnDelete();
            $table->foreignId('candidate_lead_id')->constrained('crm_leads')->cascadeOnDelete();
            $table->string('match_field', 20); // email | phone
            $table->string('match_value');
            $table->string('status', 20)->default('pending'); // pending | merged | kept | dismissed
            $table->foreignId('resolved_by_user_id')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('resolved_at')->nullable();
            $table->timestamps();

            $table->unique(['existing_lead_id', 'candidate_lead_id']);
            $table->index(['organization_id', 'status']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('crm_duplicate_reviews');
    }
};
