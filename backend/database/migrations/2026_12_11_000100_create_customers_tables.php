<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Customers: the post-sale account layer. A customer is a company; each
 * product it buys in a business engine is an engagement. Health, status and
 * lifetime value are derived from engagements and activity
 * (App\Services\Customers\CustomerHealthService).
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('customers', function (Blueprint $table) {
            $table->id();
            $table->foreignId('organization_id')->constrained()->cascadeOnDelete();
            $table->foreignId('source_crm_lead_id')->nullable()->constrained('crm_leads')->nullOnDelete();
            $table->foreignId('owner_user_id')->nullable()->constrained('users')->nullOnDelete();
            $table->string('name');
            // Matching keys: lowercased name without legal suffixes, and the company web domain.
            $table->string('normalized_name')->nullable();
            $table->string('domain')->nullable();
            $table->string('industry', 120)->nullable();
            $table->string('city', 120)->nullable();
            $table->string('country', 120)->nullable();
            $table->string('website')->nullable();
            $table->string('email')->nullable();
            $table->string('phone', 40)->nullable();
            $table->string('primary_engine', 40)->nullable();
            $table->string('status', 20)->default('onboarding');
            $table->timestamp('status_changed_at')->nullable();
            // A manager can pin a status; it wins over the derived one until cleared.
            $table->string('pinned_status', 20)->nullable();
            $table->string('pinned_status_reason')->nullable();
            $table->foreignId('pinned_by_user_id')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('pinned_at')->nullable();
            $table->unsignedTinyInteger('health_score')->default(0);
            $table->json('health_breakdown')->nullable();
            $table->timestamp('health_computed_at')->nullable();
            $table->decimal('lifetime_value_usd', 15, 2)->default(0);
            $table->timestamp('customer_since')->nullable();
            $table->timestamp('last_activity_at')->nullable();
            $table->timestamp('churned_at')->nullable();
            $table->json('meta')->nullable();
            $table->timestamps();
            $table->softDeletes();

            $table->index(['organization_id', 'status']);
            $table->index(['organization_id', 'owner_user_id']);
            $table->index(['organization_id', 'country']);
            $table->index(['organization_id', 'primary_engine']);
            $table->index(['organization_id', 'domain']);
            $table->index(['organization_id', 'normalized_name']);
            $table->index(['organization_id', 'customer_since']);
        });

        Schema::create('customer_engagements', function (Blueprint $table) {
            $table->id();
            $table->foreignId('organization_id')->constrained()->cascadeOnDelete();
            $table->foreignId('customer_id')->constrained('customers')->cascadeOnDelete();
            // The won deal this engagement came from (one engagement per deal).
            $table->foreignId('crm_lead_id')->nullable()->unique()->constrained('crm_leads')->nullOnDelete();
            $table->string('engine', 40);
            $table->string('product_name');
            $table->string('tier', 40)->nullable();
            $table->string('billing_type', 20)->default('one_off'); // one_off | term | retainer
            $table->decimal('value', 15, 2)->nullable();
            $table->char('currency', 3)->default('USD');
            $table->decimal('value_usd', 15, 2)->default(0);
            $table->timestamp('starts_at')->nullable();
            $table->timestamp('ends_at')->nullable();
            $table->string('status', 20)->default('onboarding');
            $table->unsignedTinyInteger('onboarding_steps_total')->default(0);
            $table->unsignedTinyInteger('onboarding_steps_done')->default(0);
            $table->foreignId('renewed_from_id')->nullable()->constrained('customer_engagements')->nullOnDelete();
            $table->string('source', 40)->default('crm');
            $table->string('source_ref')->nullable();
            $table->timestamp('cancelled_at')->nullable();
            $table->json('meta')->nullable();
            $table->timestamps();
            $table->softDeletes();

            $table->index(['organization_id', 'engine']);
            $table->index(['organization_id', 'ends_at']);
            $table->index(['customer_id', 'status']);
            $table->unique(['organization_id', 'source', 'source_ref']);
        });

        Schema::create('customer_contacts', function (Blueprint $table) {
            $table->id();
            $table->foreignId('organization_id')->constrained()->cascadeOnDelete();
            $table->foreignId('customer_id')->constrained('customers')->cascadeOnDelete();
            $table->string('name');
            $table->string('email')->nullable();
            $table->string('phone', 40)->nullable();
            $table->string('role', 120)->nullable();
            $table->boolean('is_primary')->default(false);
            $table->boolean('email_opt_out')->default(false);
            $table->timestamp('opted_out_at')->nullable();
            $table->string('source', 40)->default('manual');
            $table->timestamps();

            $table->index(['organization_id', 'email']);
            $table->index(['customer_id', 'is_primary']);
        });

        Schema::create('customer_activities', function (Blueprint $table) {
            $table->id();
            $table->foreignId('organization_id')->constrained()->cascadeOnDelete();
            $table->foreignId('customer_id')->constrained('customers')->cascadeOnDelete();
            $table->foreignId('user_id')->nullable()->constrained('users')->nullOnDelete();
            $table->string('type', 40)->default('note');
            $table->string('title');
            $table->text('body')->nullable();
            $table->timestamp('happened_at');
            $table->string('source', 40)->default('manual');
            // Idempotency key for system and imported entries (e.g. "crm_lead:12:converted").
            $table->string('source_ref')->nullable();
            $table->json('meta')->nullable();
            $table->timestamps();

            $table->index(['customer_id', 'happened_at']);
            $table->index(['organization_id', 'type']);
            $table->unique(['customer_id', 'source_ref']);
        });

        Schema::create('customer_metrics_daily', function (Blueprint $table) {
            $table->id();
            $table->foreignId('organization_id')->constrained()->cascadeOnDelete();
            $table->date('date');
            $table->unsignedInteger('total')->default(0);
            $table->unsignedInteger('active')->default(0);
            $table->unsignedInteger('onboarding')->default(0);
            $table->unsignedInteger('renewal_due')->default(0);
            $table->unsignedInteger('at_risk')->default(0);
            $table->unsignedInteger('churned')->default(0);
            $table->unsignedInteger('new_customers')->default(0);
            $table->unsignedInteger('churned_today')->default(0);
            $table->decimal('total_ltv_usd', 15, 2)->default(0);
            $table->decimal('avg_ltv_usd', 15, 2)->default(0);
            $table->json('engine_counts')->nullable();
            $table->timestamps();

            $table->unique(['organization_id', 'date']);
        });

        Schema::table('crm_pipelines', function (Blueprint $table) {
            $table->string('engine', 40)->nullable()->after('currency_code');
        });

        Schema::table('crm_leads', function (Blueprint $table) {
            $table->string('engine', 40)->nullable()->after('pipeline_id');
            $table->foreignId('customer_id')->nullable()->after('engine')->constrained('customers')->nullOnDelete();
            $table->index(['organization_id', 'customer_id']);
        });
    }

    public function down(): void
    {
        Schema::table('crm_leads', function (Blueprint $table) {
            $table->dropIndex(['organization_id', 'customer_id']);
            $table->dropConstrainedForeignId('customer_id');
            $table->dropColumn('engine');
        });
        Schema::table('crm_pipelines', function (Blueprint $table) {
            $table->dropColumn('engine');
        });
        Schema::dropIfExists('customer_metrics_daily');
        Schema::dropIfExists('customer_activities');
        Schema::dropIfExists('customer_contacts');
        Schema::dropIfExists('customer_engagements');
        Schema::dropIfExists('customers');
    }
};
