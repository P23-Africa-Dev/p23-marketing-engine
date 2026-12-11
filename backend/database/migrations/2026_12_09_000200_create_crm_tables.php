<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Native CRM, ported from the Factory23 CRM (leads, contacts, pipelines,
 * labels-as-stages, notes, activities) plus the automation tables the
 * dashboard's CRM MVP contract needs (reminders, settings).
 *
 * Tables are prefixed crm_ because `leads` already holds Smart Leads
 * discovery results (ported from the Sales Engine).
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('crm_pipelines', function (Blueprint $table) {
            $table->id();
            $table->foreignId('organization_id')->constrained()->cascadeOnDelete();
            $table->string('name', 120);
            $table->char('currency_code', 3)->default('USD');
            $table->unsignedInteger('sort_order')->default(0);
            $table->boolean('is_default')->default(false);
            $table->timestamps();
            $table->unique(['organization_id', 'name']);
            $table->index(['organization_id', 'sort_order']);
        });

        Schema::create('crm_labels', function (Blueprint $table) {
            $table->id();
            $table->foreignId('organization_id')->constrained()->cascadeOnDelete();
            $table->string('name', 120);
            $table->string('slug', 120);
            $table->string('color', 20)->default('#2563EB');
            $table->unsignedInteger('sort_order')->default(0);
            $table->boolean('is_default')->default(false);
            $table->boolean('is_won')->default(false);
            $table->boolean('is_lost')->default(false);
            $table->timestamps();
            $table->unique(['organization_id', 'slug']);
        });

        Schema::create('crm_leads', function (Blueprint $table) {
            $table->id();
            $table->foreignId('organization_id')->constrained()->cascadeOnDelete();
            $table->foreignId('pipeline_id')->nullable()->constrained('crm_pipelines')->nullOnDelete();
            // Origin links: a Smart Leads result or a Social Listening signal.
            $table->foreignId('discovery_lead_id')->nullable()->unique()->constrained('leads')->nullOnDelete();
            $table->foreignId('social_signal_id')->nullable()->constrained('social_signals')->nullOnDelete();
            $table->foreignId('created_by_user_id')->nullable()->constrained('users')->nullOnDelete();
            $table->foreignId('assigned_to_user_id')->nullable()->constrained('users')->nullOnDelete();
            $table->string('name');
            $table->string('email')->nullable();
            $table->string('phone', 40)->nullable();
            $table->string('location')->nullable();
            $table->string('company_name')->nullable();
            $table->string('company_email')->nullable();
            $table->string('website')->nullable();
            $table->string('position', 120)->nullable();
            $table->string('industry', 120)->nullable();
            $table->json('profile_urls')->nullable();
            $table->string('source', 120)->nullable();
            $table->string('capture_method', 40)->default('manual');
            $table->string('channel', 40)->nullable();
            $table->string('status', 120)->default('new');
            $table->string('priority', 40)->default('medium');
            $table->decimal('budget_amount', 15, 2)->nullable();
            $table->char('budget_currency', 3)->nullable();
            $table->string('next_action')->nullable();
            $table->string('last_interaction')->nullable();
            $table->timestamp('last_interaction_at')->nullable();
            $table->text('summary')->nullable();
            $table->decimal('score', 5, 2)->nullable();
            $table->boolean('is_hot')->default(false);
            $table->string('hot_trigger_reason')->nullable();
            $table->timestamp('hot_triggered_at')->nullable();
            $table->timestamp('last_activity_at')->nullable();
            $table->timestamp('stage_entered_at')->nullable();
            $table->timestamp('lost_at')->nullable();
            $table->string('recovery_status', 20)->nullable();
            $table->timestamp('converted_at')->nullable();
            $table->json('meta')->nullable();
            $table->json('custom_fields')->nullable();
            $table->timestamps();
            $table->softDeletes();

            $table->index(['organization_id', 'status']);
            $table->index(['organization_id', 'pipeline_id']);
            $table->index(['organization_id', 'assigned_to_user_id']);
            $table->index(['organization_id', 'created_at']);
            $table->index(['organization_id', 'updated_at']);
            $table->index(['organization_id', 'email']);
            $table->index(['organization_id', 'phone']);
        });

        Schema::create('crm_lead_contacts', function (Blueprint $table) {
            $table->id();
            $table->foreignId('crm_lead_id')->constrained('crm_leads')->cascadeOnDelete();
            $table->string('name');
            $table->string('email')->nullable();
            $table->string('phone', 40)->nullable();
            $table->string('location')->nullable();
            $table->string('position', 120)->nullable();
            $table->json('profile_urls')->nullable();
            $table->unsignedInteger('sort_order')->default(0);
            $table->timestamps();
            $table->index(['crm_lead_id', 'sort_order']);
            $table->index('email');
            $table->index('phone');
        });

        Schema::create('crm_lead_notes', function (Blueprint $table) {
            $table->id();
            $table->foreignId('organization_id')->constrained()->cascadeOnDelete();
            $table->foreignId('crm_lead_id')->constrained('crm_leads')->cascadeOnDelete();
            $table->foreignId('created_by_user_id')->nullable()->constrained('users')->nullOnDelete();
            $table->text('note');
            $table->timestamps();
            $table->index(['crm_lead_id', 'created_at']);
        });

        Schema::create('crm_lead_activities', function (Blueprint $table) {
            $table->id();
            $table->foreignId('organization_id')->constrained()->cascadeOnDelete();
            $table->foreignId('crm_lead_id')->constrained('crm_leads')->cascadeOnDelete();
            $table->foreignId('created_by_user_id')->nullable()->constrained('users')->nullOnDelete();
            $table->string('type', 80)->default('note');
            $table->string('title')->nullable();
            $table->text('description')->nullable();
            $table->timestamp('happened_at')->nullable();
            $table->timestamp('due_at')->nullable();
            $table->json('meta')->nullable();
            $table->timestamps();
            $table->index(['crm_lead_id', 'created_at']);
            $table->index(['organization_id', 'type']);
        });

        Schema::create('crm_preferences', function (Blueprint $table) {
            $table->id();
            $table->foreignId('organization_id')->constrained()->cascadeOnDelete();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->foreignId('pipeline_id')->nullable()->constrained('crm_pipelines')->nullOnDelete();
            $table->timestamps();
            $table->unique(['organization_id', 'user_id']);
        });

        Schema::create('crm_reminders', function (Blueprint $table) {
            $table->id();
            $table->foreignId('organization_id')->constrained()->cascadeOnDelete();
            $table->foreignId('crm_lead_id')->constrained('crm_leads')->cascadeOnDelete();
            $table->foreignId('owner_id')->nullable()->constrained('users')->nullOnDelete();
            $table->foreignId('activity_id')->nullable()->constrained('crm_lead_activities')->nullOnDelete();
            $table->text('note');
            $table->timestamp('due_at');
            $table->timestamp('completed_at')->nullable();
            $table->timestamps();
            $table->index(['organization_id', 'completed_at', 'due_at']);
        });

        Schema::create('crm_automation_settings', function (Blueprint $table) {
            $table->id();
            $table->foreignId('organization_id')->unique()->constrained()->cascadeOnDelete();
            $table->json('settings');
            $table->timestamps();
        });
    }

    public function down(): void
    {
        foreach ([
            'crm_automation_settings', 'crm_reminders', 'crm_preferences', 'crm_lead_activities',
            'crm_lead_notes', 'crm_lead_contacts', 'crm_leads', 'crm_labels', 'crm_pipelines',
        ] as $table) {
            Schema::dropIfExists($table);
        }
    }
};
