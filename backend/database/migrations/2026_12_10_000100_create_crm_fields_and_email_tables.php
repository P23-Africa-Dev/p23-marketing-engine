<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * CRM custom lead fields, connected mailboxes (Gmail / Microsoft / Zoho /
 * IMAP-SMTP), lead email threads and the CRM settings switch — the final
 * Factory23 schema, adapted: company_id points at the workspace
 * `organizations` row and lead_id at `crm_leads`.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('organizations', function (Blueprint $table): void {
            $table->boolean('crm_bulk_import_enabled')->default(true);
        });

        Schema::create('lead_field_definitions', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('company_id')->constrained('organizations')->cascadeOnDelete();
            $table->string('key', 64);
            $table->string('label', 80);
            $table->string('description', 255)->nullable();
            $table->string('type', 32);
            $table->json('options')->nullable();
            $table->boolean('is_required')->default(false);
            $table->boolean('show_on_create')->default(true);
            $table->boolean('show_in_list')->default(true);
            $table->boolean('is_universal')->default(false);
            $table->string('universal_request_status', 20)->nullable();
            $table->string('status', 20)->default('active');
            $table->unsignedInteger('sort_order')->default(0);
            $table->foreignId('created_by_user_id')->nullable()->constrained('users')->nullOnDelete();
            $table->foreignId('reviewed_by_user_id')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('reviewed_at')->nullable();
            $table->string('decline_reason', 255)->nullable();
            $table->timestamps();

            $table->unique(['company_id', 'key']);
            $table->index(['company_id', 'status', 'sort_order']);
        });

        Schema::create('email_accounts', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('company_id')->constrained('organizations')->cascadeOnDelete();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->string('provider'); // google, microsoft, zoho, imap_smtp
            $table->string('email');
            $table->string('display_name')->nullable();
            // OAuth (encrypted at rest via the model's encrypted casts)
            $table->text('access_token_encrypted')->nullable();
            $table->text('refresh_token_encrypted')->nullable();
            $table->timestamp('token_expires_at')->nullable();
            $table->timestamp('last_token_refresh_at')->nullable();
            $table->json('scopes')->nullable();
            $table->json('provider_metadata')->nullable();
            // SMTP (password encrypted at rest)
            $table->string('smtp_host')->nullable();
            $table->unsignedSmallInteger('smtp_port')->nullable();
            $table->string('smtp_encryption')->nullable();
            $table->string('smtp_username')->nullable();
            $table->text('smtp_password_encrypted')->nullable();
            $table->boolean('send_via_platform')->default(false);
            // IMAP (password encrypted at rest)
            $table->string('imap_host')->nullable();
            $table->unsignedSmallInteger('imap_port')->nullable();
            $table->string('imap_encryption')->nullable();
            $table->string('imap_username')->nullable();
            $table->text('imap_password_encrypted')->nullable();
            // Sync state
            $table->text('history_id')->nullable();
            $table->timestamp('last_synced_at')->nullable();
            // Status
            $table->string('status')->default('active'); // active, error, disconnected, expired
            $table->boolean('is_default')->default(false);
            $table->text('last_error_message')->nullable();
            $table->timestamp('last_error_at')->nullable();
            $table->timestamp('connected_at')->nullable();
            $table->timestamp('disconnected_at')->nullable();
            $table->timestamps();
            $table->softDeletes();

            $table->index(['company_id', 'user_id']);
            $table->index(['company_id', 'provider']);
            $table->index(['company_id', 'status']);
            $table->unique(['company_id', 'user_id', 'email']);
        });

        Schema::create('crm_email_threads', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('company_id')->constrained('organizations')->cascadeOnDelete();
            $table->foreignId('lead_id')->nullable()->constrained('crm_leads')->nullOnDelete();
            $table->string('gmail_thread_id');
            $table->string('subject')->nullable();
            $table->text('snippet')->nullable();
            $table->timestamp('last_message_at')->nullable();
            $table->unsignedInteger('unread_count')->default(0);
            $table->unsignedInteger('message_count')->default(0);
            $table->json('participant_emails')->nullable();
            $table->timestamps();

            $table->unique(['company_id', 'gmail_thread_id']);
            $table->index(['company_id', 'lead_id']);
            $table->index(['company_id', 'last_message_at']);
        });

        Schema::create('crm_email_messages', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('company_id')->constrained('organizations')->cascadeOnDelete();
            $table->foreignId('thread_id')->constrained('crm_email_threads')->cascadeOnDelete();
            $table->foreignId('lead_id')->nullable()->constrained('crm_leads')->nullOnDelete();
            $table->string('gmail_message_id');
            $table->string('gmail_thread_id')->nullable();
            $table->string('direction'); // sent | received
            $table->string('status')->default('sent'); // sending | sent | delivered | failed
            $table->string('from_name')->nullable();
            $table->string('from_email')->nullable();
            $table->json('to_recipients')->nullable();
            $table->json('cc_recipients')->nullable();
            $table->json('bcc_recipients')->nullable();
            $table->string('subject')->nullable();
            $table->longText('body_html')->nullable();
            $table->longText('body_text')->nullable();
            $table->boolean('is_read')->default(false);
            $table->boolean('is_starred')->default(false);
            $table->foreignId('sent_by_user_id')->nullable()->constrained('users')->nullOnDelete();
            $table->string('gmail_account_email')->nullable();
            $table->text('error_message')->nullable();
            $table->timestamp('sent_at')->nullable();
            $table->timestamp('received_at')->nullable();
            $table->softDeletes();
            $table->timestamps();

            $table->unique(['company_id', 'gmail_message_id']);
            $table->index(['company_id', 'lead_id', 'created_at']);
            $table->index(['thread_id', 'created_at']);
            $table->index(['company_id', 'status']);
        });

        Schema::create('crm_email_attachments', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('company_id')->constrained('organizations')->cascadeOnDelete();
            $table->foreignId('message_id')->nullable()->constrained('crm_email_messages')->cascadeOnDelete();
            $table->foreignId('uploaded_by_user_id')->nullable()->constrained('users')->nullOnDelete();
            $table->text('gmail_attachment_id')->nullable();
            $table->string('gmail_message_id')->nullable();
            $table->string('filename');
            $table->string('mime_type')->nullable();
            $table->unsignedBigInteger('size_bytes')->default(0);
            $table->string('storage_disk')->default('local');
            $table->string('storage_path')->nullable();
            $table->string('sync_status')->default('pending'); // pending | synced | failed | uploaded
            $table->timestamps();

            $table->index(['company_id', 'message_id']);
        });

        Schema::create('crm_email_activity_logs', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('company_id')->constrained('organizations')->cascadeOnDelete();
            $table->foreignId('user_id')->nullable()->constrained('users')->nullOnDelete();
            $table->foreignId('message_id')->nullable()->constrained('crm_email_messages')->nullOnDelete();
            $table->foreignId('thread_id')->nullable()->constrained('crm_email_threads')->nullOnDelete();
            $table->foreignId('lead_id')->nullable()->constrained('crm_leads')->nullOnDelete();
            $table->string('action');
            $table->json('metadata')->nullable();
            $table->timestamps();

            $table->index(['company_id', 'created_at']);
            $table->index(['company_id', 'lead_id', 'created_at']);
        });

        Schema::create('email_reply_routes', function (Blueprint $table): void {
            $table->id();
            $table->string('token', 64)->unique();
            $table->foreignId('company_id')->constrained('organizations')->cascadeOnDelete();
            $table->foreignId('email_account_id')->nullable()->constrained('email_accounts')->nullOnDelete();
            $table->string('provider_message_id'); // "platform-<Message-ID>"
            $table->string('message_id_header');
            $table->timestamps();

            $table->index(['company_id', 'provider_message_id']);
        });
    }

    public function down(): void
    {
        foreach (['email_reply_routes', 'crm_email_activity_logs', 'crm_email_attachments', 'crm_email_messages',
            'crm_email_threads', 'email_accounts', 'lead_field_definitions'] as $table) {
            Schema::dropIfExists($table);
        }

        Schema::table('organizations', function (Blueprint $table): void {
            $table->dropColumn('crm_bulk_import_enabled');
        });
    }
};
