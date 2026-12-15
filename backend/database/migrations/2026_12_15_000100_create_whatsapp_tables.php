<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * WhatsApp Business messaging: one conversation per number, its messages,
 * the WABA's templates, raw webhook events and the workspace settings.
 * Additive only: no existing table is changed.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('whatsapp_conversations', function (Blueprint $table) {
            $table->id();
            $table->foreignId('organization_id')->constrained()->cascadeOnDelete();
            $table->string('wa_id', 20);
            $table->string('phone_e164', 24);
            $table->string('profile_name')->nullable();
            $table->foreignId('crm_lead_id')->nullable()->constrained('crm_leads')->nullOnDelete();
            $table->foreignId('assigned_user_id')->nullable()->constrained('users')->nullOnDelete();
            $table->string('reachability', 20)->default('unknown');
            $table->timestamp('opted_in_at')->nullable();
            $table->string('opt_in_source', 30)->nullable();
            $table->timestamp('opted_out_at')->nullable();
            $table->timestamp('last_inbound_at')->nullable();
            $table->timestamp('last_outbound_at')->nullable();
            $table->string('last_message_preview', 255)->nullable();
            $table->timestamp('last_message_at')->nullable();
            $table->unsignedInteger('unread_count')->default(0);
            $table->string('status', 20)->default('open');
            $table->timestamps();

            $table->unique(['organization_id', 'wa_id']);
            $table->index(['organization_id', 'last_message_at']);
            $table->index(['organization_id', 'assigned_user_id']);
            $table->index('crm_lead_id');
        });

        Schema::create('whatsapp_messages', function (Blueprint $table) {
            $table->id();
            $table->foreignId('organization_id')->constrained()->cascadeOnDelete();
            $table->foreignId('conversation_id')->constrained('whatsapp_conversations')->cascadeOnDelete();
            $table->foreignId('crm_lead_id')->nullable()->constrained('crm_leads')->nullOnDelete();
            $table->string('direction', 3);
            $table->string('type', 30)->default('text');
            $table->text('body')->nullable();
            $table->string('template_name')->nullable();
            $table->string('template_language', 20)->nullable();
            $table->json('template_variables')->nullable();
            $table->json('media')->nullable();
            $table->string('wamid')->nullable()->unique();
            $table->string('reply_to_wamid')->nullable();
            $table->string('status', 20)->default('queued');
            $table->string('error_code', 20)->nullable();
            $table->string('error_message', 500)->nullable();
            $table->foreignId('sent_by_user_id')->nullable()->constrained('users')->nullOnDelete();
            $table->string('trigger', 20)->nullable();
            $table->string('idempotency_key')->nullable()->unique();
            $table->timestamp('sent_at')->nullable();
            $table->timestamp('delivered_at')->nullable();
            $table->timestamp('read_at')->nullable();
            $table->timestamp('failed_at')->nullable();
            $table->timestamps();

            $table->index(['conversation_id', 'id']);
            $table->index(['organization_id', 'trigger', 'created_at']);
        });

        Schema::create('whatsapp_templates', function (Blueprint $table) {
            $table->id();
            $table->foreignId('organization_id')->constrained()->cascadeOnDelete();
            $table->string('meta_template_id')->nullable();
            $table->string('name');
            $table->string('language', 20);
            $table->string('category', 30)->nullable();
            $table->string('status', 30)->default('PENDING');
            $table->json('components')->nullable();
            $table->unsignedSmallInteger('variable_count')->default(0);
            $table->string('rejected_reason')->nullable();
            $table->timestamp('synced_at')->nullable();
            $table->timestamps();

            $table->unique(['organization_id', 'name', 'language']);
        });

        Schema::create('whatsapp_webhook_events', function (Blueprint $table) {
            $table->id();
            $table->string('field', 60)->nullable();
            $table->longText('raw_body');
            $table->string('signature', 120)->nullable();
            $table->string('status', 20)->default('received');
            $table->unsignedSmallInteger('attempts')->default(0);
            $table->string('error', 1000)->nullable();
            $table->string('relay_status', 20)->nullable();
            $table->timestamp('relayed_at')->nullable();
            $table->timestamp('processed_at')->nullable();
            $table->timestamps();

            $table->index('created_at');
            $table->index('status');
        });

        Schema::create('whatsapp_settings', function (Blueprint $table) {
            $table->id();
            $table->foreignId('organization_id')->unique()->constrained()->cascadeOnDelete();
            $table->boolean('greeting_enabled')->default(false);
            $table->foreignId('greeting_template_id')->nullable()->constrained('whatsapp_templates')->nullOnDelete();
            $table->json('greeting_variable_map')->nullable();
            $table->json('greeting_sources')->nullable();
            $table->boolean('notify_rep_on_reply')->default(true);
            $table->timestamp('paused_at')->nullable();
            $table->string('paused_reason')->nullable();
            $table->json('number_info')->nullable();
            $table->timestamp('number_info_synced_at')->nullable();
            $table->timestamp('last_alert_at')->nullable();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('whatsapp_settings');
        Schema::dropIfExists('whatsapp_webhook_events');
        Schema::dropIfExists('whatsapp_templates');
        Schema::dropIfExists('whatsapp_messages');
        Schema::dropIfExists('whatsapp_conversations');
    }
};
