<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Mirrors of the website's unfinished forms (resources "quiz_drafts" and
 * "contact_drafts"), saved step by step as the visitor goes. An abandoned one
 * with an email becomes a CRM lead after a delay (see LegacyIntakeService).
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('legacy_quiz_drafts', function (Blueprint $t) {
            $t->id();
            $t->unsignedBigInteger('legacy_id')->unique();
            $t->string('draft_key', 64)->nullable()->index();
            $t->string('status')->nullable()->index();
            $t->unsignedTinyInteger('reached_step')->nullable();
            $t->boolean('submit_failed')->nullable();
            $t->json('answers')->nullable();
            $t->boolean('cat5_na')->nullable();
            $t->string('full_name')->nullable();
            $t->string('email')->nullable()->index();
            $t->string('phone')->nullable();
            $t->string('company_name')->nullable();
            $t->unsignedBigInteger('quiz_submission_id')->nullable()->index();
            $t->string('visitor_id')->nullable()->index();
            $t->string('visit_session_id')->nullable()->index();
            $t->string('ip_address')->nullable();
            $t->text('user_agent')->nullable();
            $t->string('locale')->nullable();
            $t->timestamp('submit_attempted_at')->nullable();
            $t->timestamp('last_activity_at')->nullable()->index();
            $t->timestamp('submitted_at')->nullable();
            $t->timestamp('followed_up_at')->nullable();
            $t->unsignedBigInteger('followed_up_by')->nullable();
            $t->json('payload')->nullable();
            $t->timestamp('legacy_created_at')->nullable()->index();
            $t->timestamp('legacy_updated_at')->nullable()->index();
            $t->timestamp('synced_at')->nullable();
            $t->softDeletes();
            $t->timestamps();
        });

        Schema::create('legacy_contact_drafts', function (Blueprint $t) {
            $t->id();
            $t->unsignedBigInteger('legacy_id')->unique();
            $t->string('draft_key', 64)->nullable()->index();
            $t->string('status')->nullable()->index();
            $t->unsignedTinyInteger('reached_step')->nullable();
            $t->boolean('send_failed')->nullable();
            $t->json('answers')->nullable();
            $t->string('name')->nullable();
            $t->string('email')->nullable()->index();
            $t->string('phone')->nullable();
            $t->string('country_code')->nullable();
            $t->string('company_name')->nullable();
            $t->unsignedBigInteger('contact_submission_id')->nullable()->index();
            $t->string('flow_id')->nullable();
            $t->string('ip_address')->nullable();
            $t->text('user_agent')->nullable();
            $t->string('locale')->nullable();
            $t->timestamp('step_2_at')->nullable();
            $t->timestamp('step_3_at')->nullable();
            $t->timestamp('send_attempted_at')->nullable();
            $t->timestamp('last_activity_at')->nullable()->index();
            $t->timestamp('submitted_at')->nullable();
            $t->timestamp('followed_up_at')->nullable();
            $t->unsignedBigInteger('followed_up_by')->nullable();
            $t->json('payload')->nullable();
            $t->timestamp('legacy_created_at')->nullable()->index();
            $t->timestamp('legacy_updated_at')->nullable()->index();
            $t->timestamp('synced_at')->nullable();
            $t->softDeletes();
            $t->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('legacy_contact_drafts');
        Schema::dropIfExists('legacy_quiz_drafts');
    }
};
