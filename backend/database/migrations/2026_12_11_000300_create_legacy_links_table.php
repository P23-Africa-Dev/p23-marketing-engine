<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Where each legacy website record went (CRM lead, customer, engagement or a
 * timeline signal). Makes the legacy intake idempotent and auditable; the
 * legacy_* mirror itself is never written by the intake.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('legacy_links', function (Blueprint $table) {
            $table->id();
            $table->foreignId('organization_id')->constrained()->cascadeOnDelete();
            $table->string('legacy_resource', 64);
            $table->unsignedBigInteger('legacy_id');
            $table->foreignId('crm_lead_id')->nullable()->constrained('crm_leads')->nullOnDelete();
            $table->foreignId('customer_id')->nullable()->constrained('customers')->nullOnDelete();
            $table->foreignId('customer_engagement_id')->nullable()->constrained('customer_engagements')->nullOnDelete();
            $table->string('outcome', 20); // created | merged | signal | skipped
            $table->string('note')->nullable();
            $table->timestamp('processed_at');
            $table->timestamps();

            $table->unique(['legacy_resource', 'legacy_id']);
            $table->index(['crm_lead_id']);
            $table->index(['customer_id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('legacy_links');
    }
};
