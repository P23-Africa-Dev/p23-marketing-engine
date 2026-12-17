<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Website analytics (/analytics):
 *
 * - Mirror columns the P23 Africa website sends (or will send): the bot flag
 *   and its first-party visitor / visit-session ids on page visits and on
 *   every form record, so leads can be tied to the visit that brought them.
 * - legacy_tracked_events: CTA clicks stored by the website (pull only).
 * - web_sessions: human visits grouped into sessions (WebSessionBuilder),
 *   the base of every website and social figure.
 */
return new class extends Migration
{
    private const FORM_MIRRORS = [
        'legacy_contact_submissions', 'legacy_consultation_applications', 'legacy_brn_submissions',
        'legacy_seats', 'legacy_playbook_downloads', 'legacy_sales_book_downloads', 'legacy_ultimate_funding_downloads',
    ];

    public function up(): void
    {
        Schema::table('legacy_page_visits', function (Blueprint $t) {
            $t->boolean('is_bot')->nullable()->after('is_unique_visitor');
            $t->string('visitor_id', 64)->nullable()->index();
            $t->string('visit_session_id', 64)->nullable()->index();
        });

        foreach (self::FORM_MIRRORS as $table) {
            Schema::table($table, function (Blueprint $t) {
                $t->string('visitor_id', 64)->nullable()->index();
                $t->string('visit_session_id', 64)->nullable()->index();
            });
        }

        Schema::create('legacy_tracked_events', function (Blueprint $t) {
            $t->id();
            $t->unsignedBigInteger('legacy_id')->unique();
            $t->string('event_key', 64)->nullable()->index();
            $t->string('label')->nullable();
            $t->text('target_url')->nullable();
            $t->string('route_name')->nullable()->index();
            $t->unsignedBigInteger('page_visit_id')->nullable()->index();
            $t->string('visitor_id', 64)->nullable()->index();
            $t->string('visit_session_id', 64)->nullable()->index();
            $t->json('payload')->nullable();
            $t->timestamp('legacy_created_at')->nullable()->index();
            $t->timestamp('legacy_updated_at')->nullable()->index();
            $t->timestamp('synced_at')->nullable();
            $t->softDeletes();
            $t->timestamps();
        });

        Schema::create('web_sessions', function (Blueprint $t) {
            $t->id();
            $t->string('session_key', 120)->unique();
            $t->string('visitor_key', 80)->index();
            $t->timestamp('started_at')->nullable()->index();
            $t->timestamp('ended_at')->nullable()->index();
            $t->unsignedBigInteger('entry_visit_id')->nullable();
            $t->string('entry_route')->nullable()->index();
            $t->string('entry_title')->nullable();
            $t->text('entry_url')->nullable();
            $t->text('entry_referrer')->nullable();
            $t->string('referrer_host')->nullable();
            $t->string('source', 24)->index();     // TrafficSourceClassifier class
            $t->string('platform', 24)->nullable()->index(); // social platform, if any
            $t->string('utm_source')->nullable();
            $t->string('utm_medium')->nullable();
            $t->string('utm_campaign')->nullable();
            $t->unsignedInteger('page_views');
            $t->json('routes');
            $t->unsignedInteger('measured_seconds')->default(0);
            $t->unsignedInteger('measured_views')->default(0);
            $t->boolean('engaged')->default(false);
            $t->boolean('high_intent')->default(false);
            $t->string('device', 16)->nullable();
            $t->string('country')->nullable();
            $t->string('ip_address', 64)->nullable()->index();
            $t->timestamps();
            $t->index(['source', 'started_at']);
            $t->index(['platform', 'started_at']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('web_sessions');
        Schema::dropIfExists('legacy_tracked_events');
        foreach (self::FORM_MIRRORS as $table) {
            Schema::table($table, function (Blueprint $t) {
                $t->dropIndex(['visitor_id']);
                $t->dropIndex(['visit_session_id']);
                $t->dropColumn(['visitor_id', 'visit_session_id']);
            });
        }
        Schema::table('legacy_page_visits', function (Blueprint $t) {
            $t->dropIndex(['visitor_id']);
            $t->dropIndex(['visit_session_id']);
            $t->dropColumn(['is_bot', 'visitor_id', 'visit_session_id']);
        });
    }
};
