<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Mirror of the P23 Africa website's quiz_submissions: finished African
 * Market Entry Readiness Assessments (resource "quiz_submissions"). The
 * website keeps unfinished ones in quiz_drafts, which is not bridged.
 *
 * Same conventions as the other legacy_* tables (see
 * 2026_12_08_130000_create_legacy_mirror_tables): typed columns use the
 * website's names and are all nullable; the raw row is kept in payload.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('legacy_quiz_submissions', function (Blueprint $t) {
            $t->id();
            $t->unsignedBigInteger('legacy_id')->unique();

            $t->string('full_name')->nullable();
            $t->string('email')->nullable()->index();
            $t->string('phone', 64)->nullable();
            $t->string('company_name')->nullable();
            $t->string('website', 2048)->nullable();
            $t->string('role')->nullable();
            $t->string('industry')->nullable();
            $t->json('target_markets')->nullable();
            $t->text('expansion_plans')->nullable();

            $t->json('answers')->nullable();
            $t->boolean('cat5_na')->nullable();
            $t->unsignedSmallInteger('total_score')->nullable();
            $t->unsignedSmallInteger('max_score')->nullable();
            $t->unsignedTinyInteger('percentage')->nullable()->index();
            $t->string('tier_id', 32)->nullable()->index();
            $t->string('tier_name', 100)->nullable();
            $t->string('biggest_risk_category')->nullable();
            $t->json('category_scores')->nullable();

            $t->string('locale', 10)->nullable();
            $t->string('draft_key', 64)->nullable()->index();
            $t->string('visitor_id', 64)->nullable()->index();
            $t->string('visit_session_id', 64)->nullable()->index();
            $t->string('ip_address', 64)->nullable();
            $t->text('user_agent')->nullable();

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
        Schema::dropIfExists('legacy_quiz_submissions');
    }
};
