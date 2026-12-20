<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Email Automation (/email-automation): sequences of timed emails sent from a
 * team member's connected mailbox to CRM leads, who they are sent to, each
 * email sent, and the addresses that must never be emailed again.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('email_sequences', function (Blueprint $t) {
            $t->id();
            $t->unsignedBigInteger('organization_id')->index();
            $t->string('name', 150);
            $t->string('automation_type', 40)->default('sequential_nurture');
            $t->string('tone', 40)->nullable();
            $t->string('engine', 40)->nullable();
            // manual | lead_created | lead_qualified
            $t->string('trigger', 30)->default('manual');
            $t->json('audience')->nullable();
            // draft | active | paused
            $t->string('status', 12)->default('draft')->index();
            $t->boolean('stop_on_reply')->default(true);
            $t->foreignId('sender_user_id')->nullable()->constrained('users')->nullOnDelete();
            $t->foreignId('created_by_user_id')->nullable()->constrained('users')->nullOnDelete();
            $t->timestamp('activated_at')->nullable();
            $t->timestamps();
        });

        Schema::create('email_sequence_steps', function (Blueprint $t) {
            $t->id();
            $t->foreignId('email_sequence_id')->constrained()->cascadeOnDelete();
            $t->unsignedSmallInteger('position');
            $t->unsignedInteger('delay_hours')->default(0);
            $t->string('subject', 200);
            $t->text('body_text');
            $t->timestamps();
            $t->unique(['email_sequence_id', 'position']);
        });

        Schema::create('email_sequence_enrollments', function (Blueprint $t) {
            $t->id();
            $t->foreignId('email_sequence_id')->constrained()->cascadeOnDelete();
            $t->foreignId('crm_lead_id')->constrained('crm_leads')->cascadeOnDelete();
            $t->string('email');
            // active | completed | exited
            $t->string('status', 12)->default('active');
            $t->string('exit_reason', 30)->nullable();
            $t->unsignedSmallInteger('next_position')->default(1);
            $t->timestamp('next_send_at')->nullable();
            $t->timestamp('enrolled_at')->useCurrent();
            $t->timestamp('last_sent_at')->nullable();
            $t->timestamp('finished_at')->nullable();
            $t->timestamps();
            $t->unique(['email_sequence_id', 'crm_lead_id']);
            $t->index(['status', 'next_send_at']);
            $t->index('email');
        });

        Schema::create('email_sequence_sends', function (Blueprint $t) {
            $t->id();
            $t->foreignId('email_sequence_enrollment_id')->constrained()->cascadeOnDelete();
            $t->foreignId('email_sequence_step_id')->nullable()->constrained()->nullOnDelete();
            $t->unsignedBigInteger('crm_email_message_id')->nullable()->index();
            $t->string('email');
            // sent | failed
            $t->string('status', 10);
            $t->string('error', 300)->nullable();
            $t->timestamp('sent_at')->useCurrent();
            $t->timestamps();
            $t->index(['email', 'sent_at']);
        });

        Schema::create('email_suppressions', function (Blueprint $t) {
            $t->id();
            $t->unsignedBigInteger('organization_id')->index();
            $t->string('email');
            // unsubscribe | bounce | complaint | manual
            $t->string('reason', 20);
            $t->string('source', 100)->nullable();
            $t->foreignId('created_by_user_id')->nullable()->constrained('users')->nullOnDelete();
            $t->timestamps();
            $t->unique(['organization_id', 'email']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('email_suppressions');
        Schema::dropIfExists('email_sequence_sends');
        Schema::dropIfExists('email_sequence_enrollments');
        Schema::dropIfExists('email_sequence_steps');
        Schema::dropIfExists('email_sequences');
    }
};
