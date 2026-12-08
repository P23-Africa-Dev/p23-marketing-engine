<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Mirror of the old P23 Africa website's Content + Applications tables.
 *
 * Conventions for every legacy_* table:
 *  - legacy_id:          id in the old database (unique)
 *  - typed columns:      same names as the old schema, all nullable
 *  - payload:            full raw row as received (schema-drift safe)
 *  - legacy_created_at / legacy_updated_at: old timestamps
 *  - synced_at:          last time the mirror row was written
 *  - deleted_at:         soft delete when the source row is deleted
 *  - parent references keep the OLD ids (e.g. event_id = legacy events.id)
 */
return new class extends Migration
{
    private function mirror(string $table, Closure $columns, bool $payload = true): void
    {
        Schema::create($table, function (Blueprint $t) use ($columns, $payload) {
            $t->id();
            $t->unsignedBigInteger('legacy_id')->unique();
            $columns($t);
            if ($payload) {
                $t->json('payload')->nullable();
            }
            $t->timestamp('legacy_created_at')->nullable()->index();
            $t->timestamp('legacy_updated_at')->nullable()->index();
            $t->timestamp('synced_at')->nullable();
            $t->softDeletes();
            $t->timestamps();
        });
    }

    public function up(): void
    {
        Schema::create('legacy_sync_states', function (Blueprint $t) {
            $t->id();
            $t->string('resource', 64)->unique();
            $t->string('watermark', 32)->nullable(); // old server time, "Y-m-d H:i:s"
            $t->timestamp('last_backfill_at')->nullable();
            $t->timestamp('last_reconciled_at')->nullable();
            $t->timestamp('last_webhook_at')->nullable();
            $t->timestamp('last_ids_check_at')->nullable();
            $t->text('last_error')->nullable();
            $t->timestamp('last_error_at')->nullable();
            $t->timestamps();
        });

        // ---- Content › Events -------------------------------------------------
        $this->mirror('legacy_events', function (Blueprint $t) {
            $t->string('title')->nullable();
            $t->string('slug')->nullable()->index();
            $t->string('subtitle', 1000)->nullable();
            $t->longText('description')->nullable();
            $t->string('image')->nullable();
            $t->string('image_url', 1000)->nullable();
            $t->string('link', 1000)->nullable();
            $t->date('event_date')->nullable()->index();
            $t->string('event_time', 16)->nullable();
            $t->string('venue')->nullable();
            $t->string('visibility', 32)->nullable();
            $t->string('display', 32)->nullable();
            $t->json('booking_fields')->nullable();
            $t->timestamp('reminder_24hr_sent_at')->nullable();
            $t->timestamp('reminder_15min_sent_at')->nullable();
            $t->json('translations')->nullable();
        });

        $this->mirror('legacy_seats', function (Blueprint $t) {
            $t->unsignedBigInteger('event_id')->nullable()->index();
            $t->string('name')->nullable();
            $t->string('email')->nullable()->index();
            $t->string('seat_code', 64)->nullable();
            $t->string('phone', 64)->nullable();
            $t->string('job_title')->nullable();
            $t->string('organization')->nullable();
            $t->string('location')->nullable();
            $t->string('industry')->nullable();
            $t->text('expectations')->nullable();
            $t->string('referral_source')->nullable();
        });

        $this->mirror('legacy_event_feedback', function (Blueprint $t) {
            $t->unsignedBigInteger('event_id')->nullable()->index();
            $t->string('email')->nullable();
            $t->string('rating', 32)->nullable();
            $t->text('comments')->nullable();
        });

        $this->mirror('legacy_event_update_histories', function (Blueprint $t) {
            $t->unsignedBigInteger('event_id')->nullable()->index();
            $t->unsignedBigInteger('updated_by')->nullable();
            $t->json('changed_fields')->nullable();
            $t->json('old_values')->nullable();
            $t->json('new_values')->nullable();
            $t->boolean('notifications_requested')->nullable();
            $t->unsignedInteger('notified_attendees_count')->nullable();
        });

        $this->mirror('legacy_event_clicks', function (Blueprint $t) {
            $t->unsignedBigInteger('event_id')->nullable()->index();
            $t->string('device_identifier')->nullable();
            $t->string('device_type', 32)->nullable();
        }, payload: false);

        $this->mirror('legacy_event_click_logs', function (Blueprint $t) {
            $t->unsignedBigInteger('event_id')->nullable()->index();
            $t->string('device_id')->nullable();
            $t->string('device_type', 32)->nullable();
        }, payload: false);

        // ---- Content › Resource hub ------------------------------------------
        $this->mirror('legacy_blogs', function (Blueprint $t) {
            $t->string('title')->nullable();
            $t->string('slug')->nullable()->index();
            $t->string('subtitle', 1000)->nullable();
            $t->longText('content_1')->nullable();
            $t->longText('content_2')->nullable();
            $t->string('image_path')->nullable();
            $t->string('image_path_url', 1000)->nullable();
            $t->string('pdf_path')->nullable();
            $t->string('pdf_path_url', 1000)->nullable();
            $t->unsignedBigInteger('user_id')->nullable();
            $t->unsignedBigInteger('category_id')->nullable()->index();
            $t->json('translations')->nullable();
        });

        $this->mirror('legacy_categories', function (Blueprint $t) {
            $t->string('name')->nullable();
            $t->text('description')->nullable();
            $t->json('translations')->nullable();
        });

        // ---- Content › Ebook downloads ---------------------------------------
        $this->mirror('legacy_playbook_downloads', function (Blueprint $t) {
            $t->string('name')->nullable();
            $t->string('email')->nullable()->index();
            $t->string('company')->nullable();
            $t->timestamp('email_sent_at')->nullable();
        });

        $this->mirror('legacy_sales_book_downloads', function (Blueprint $t) {
            $t->string('name')->nullable();
            $t->string('email')->nullable()->index();
            $t->string('company')->nullable();
            $t->string('phone', 64)->nullable();
            $t->timestamp('email_sent_at')->nullable();
        });

        $this->mirror('legacy_ultimate_funding_downloads', function (Blueprint $t) {
            $t->string('name')->nullable();
            $t->string('email')->nullable()->index();
            $t->string('country')->nullable();
            $t->string('company')->nullable();
            $t->boolean('payment_completed')->nullable();
            $t->string('payment_reference')->nullable();
            $t->decimal('amount_paid', 10, 2)->nullable();
            $t->string('payment_status', 32)->nullable()->index();
            $t->timestamp('payment_date')->nullable();
            $t->timestamp('email_sent_at')->nullable();
            $t->json('payment_data')->nullable();
        });

        // ---- Content › Contact submissions -----------------------------------
        $this->mirror('legacy_contact_submissions', function (Blueprint $t) {
            $t->string('name')->nullable();
            $t->string('company_name')->nullable();
            $t->string('email')->nullable()->index();
            $t->string('phone', 64)->nullable();
            $t->string('country_code', 16)->nullable();
            $t->json('services')->nullable();
            $t->text('message')->nullable();
            $t->unsignedBigInteger('budget_range')->nullable();
            $t->json('project_details')->nullable();
            $t->string('ip_address', 64)->nullable();
            $t->text('user_agent')->nullable();
            $t->timestamp('email_sent_at')->nullable();
            $t->string('status', 32)->nullable()->index();
            $t->string('session_id')->nullable();
            $t->unsignedInteger('keystroke_count')->nullable();
            $t->timestamp('last_activity_at')->nullable();
            $t->json('field_interactions')->nullable();
            $t->timestamp('draft_created_at')->nullable();
            $t->timestamp('submitted_at')->nullable()->index();
            $t->string('locale', 8)->nullable();
        });

        // ---- Applications › Consultations ------------------------------------
        $this->mirror('legacy_consultation_applications', function (Blueprint $t) {
            $t->string('session_id')->nullable();
            $t->string('booking_token', 64)->nullable();
            $t->string('name')->nullable();
            $t->string('email')->nullable()->index();
            $t->string('phone', 64)->nullable();
            $t->string('company')->nullable();
            $t->string('website_or_handle')->nullable();
            $t->string('industry')->nullable();
            $t->text('business_description')->nullable();
            $t->json('selected_goals')->nullable();
            $t->json('selected_challenges')->nullable();
            $t->text('desired_outcomes')->nullable();
            $t->string('status', 32)->nullable()->index();
            $t->timestamp('payment_assistance_requested_at')->nullable();
            $t->text('payment_assistance_note')->nullable();
            $t->text('payment_assistance_admin_note')->nullable();
            $t->json('draft_data')->nullable();
            $t->timestamp('draft_created_at')->nullable();
            $t->timestamp('submitted_at')->nullable()->index();
            $t->unsignedInteger('keystroke_count')->nullable();
            $t->json('field_interactions')->nullable();
            $t->string('ip_address', 64)->nullable();
            $t->text('user_agent')->nullable();
            $t->timestamp('last_activity_at')->nullable();
            $t->string('locale', 8)->nullable();
        });

        $this->mirror('legacy_consultation_payments', function (Blueprint $t) {
            $t->unsignedBigInteger('consultation_application_id')->nullable()->index();
            $t->string('payment_method', 32)->nullable();
            $t->string('payment_reference')->nullable();
            $t->decimal('amount', 10, 2)->nullable();
            $t->string('currency', 8)->nullable();
            $t->string('status', 32)->nullable();
            $t->json('payment_data')->nullable();
            $t->timestamp('paid_at')->nullable();
        });

        $this->mirror('legacy_scheduled_sessions', function (Blueprint $t) {
            $t->unsignedBigInteger('consultation_application_id')->nullable()->index();
            $t->date('session_date')->nullable();
            $t->string('session_time', 16)->nullable();
            $t->string('timezone', 64)->nullable();
            $t->string('meet_link', 1000)->nullable();
            $t->string('google_calendar_event_id')->nullable();
            $t->string('google_meet_link', 1000)->nullable();
            $t->string('calendar_html_link', 1000)->nullable();
            $t->string('status', 32)->nullable();
            $t->text('notes')->nullable();
        });

        $this->mirror('legacy_chat_messages', function (Blueprint $t) {
            $t->unsignedBigInteger('consultation_application_id')->nullable()->index();
            $t->string('sender_name')->nullable();
            $t->string('sender_email')->nullable();
            $t->text('message')->nullable();
            $t->string('sender_type', 16)->nullable();
            $t->boolean('is_read')->nullable();
            $t->timestamp('sent_at')->nullable();
        });

        // ---- Applications › BRN ----------------------------------------------
        $this->mirror('legacy_brn_submissions', function (Blueprint $t) {
            $t->string('name')->nullable();
            $t->string('full_name')->nullable();
            $t->string('email')->nullable()->index();
            $t->string('phone', 64)->nullable();
            $t->string('country_code', 16)->nullable();
            $t->string('linkedin', 1000)->nullable();
            $t->string('company_name')->nullable();
            $t->string('reg_number')->nullable();
            $t->string('website', 1000)->nullable();
            $t->unsignedInteger('year_established')->nullable();
            $t->string('country')->nullable();
            $t->string('position')->nullable();
            $t->string('industry')->nullable();
            $t->text('categories')->nullable();
            $t->string('years_of_operation')->nullable();
            $t->string('annual_revenue')->nullable();
            $t->string('number_of_employees')->nullable();
            $t->text('offer_value')->nullable();
            $t->string('selected_outcome')->nullable();
            $t->text('goals')->nullable();
            $t->string('b2b_interest', 16)->nullable();
            $t->string('status', 32)->nullable()->index();
            $t->string('tier', 32)->nullable();
            $t->string('locale', 8)->nullable();
        });

        // ---- Applications › Click reports / Expansion guide (pull only) ------
        $this->mirror('legacy_page_visits', function (Blueprint $t) {
            $t->string('route_name')->nullable()->index();
            $t->string('page_title')->nullable();
            $t->text('page_url')->nullable();
            $t->string('device_type', 32)->nullable();
            $t->string('ip_address', 64)->nullable();
            $t->text('user_agent')->nullable();
            $t->string('browser', 64)->nullable();
            $t->string('browser_version', 64)->nullable();
            $t->string('platform', 64)->nullable();
            $t->string('platform_version', 64)->nullable();
            $t->text('referrer')->nullable();
            $t->string('session_id')->nullable();
            $t->string('country')->nullable()->index();
            $t->string('city')->nullable();
            $t->string('timezone', 64)->nullable();
            $t->decimal('latitude', 10, 7)->nullable();
            $t->decimal('longitude', 10, 7)->nullable();
            $t->boolean('is_unique_visitor')->nullable();
            $t->unsignedInteger('screen_width')->nullable();
            $t->unsignedInteger('screen_height')->nullable();
            $t->unsignedInteger('time_on_page')->nullable();
        }, payload: false);

        $this->mirror('legacy_clicks', function (Blueprint $t) {
            $t->string('route_name')->nullable()->index();
            $t->string('device_type', 32)->nullable();
            $t->unsignedInteger('click_count')->nullable();
            $t->string('ip_address', 64)->nullable();
            $t->text('user_agent')->nullable();
            $t->string('browser', 64)->nullable();
            $t->string('browser_version', 64)->nullable();
            $t->string('platform', 64)->nullable();
            $t->string('platform_version', 64)->nullable();
            $t->text('referrer')->nullable();
            $t->string('session_id')->nullable();
            $t->string('country')->nullable()->index();
            $t->string('city')->nullable();
            $t->string('page_title')->nullable();
            $t->text('page_url')->nullable();
            $t->boolean('is_unique_visitor')->nullable();
            $t->timestamp('first_visit_at')->nullable();
            $t->timestamp('last_visit_at')->nullable();
        }, payload: false);
    }

    public function down(): void
    {
        foreach ([
            'legacy_clicks', 'legacy_page_visits', 'legacy_brn_submissions', 'legacy_chat_messages',
            'legacy_scheduled_sessions', 'legacy_consultation_payments', 'legacy_consultation_applications',
            'legacy_contact_submissions', 'legacy_ultimate_funding_downloads', 'legacy_sales_book_downloads',
            'legacy_playbook_downloads', 'legacy_categories', 'legacy_blogs', 'legacy_event_click_logs',
            'legacy_event_clicks', 'legacy_event_update_histories', 'legacy_event_feedback', 'legacy_seats',
            'legacy_events', 'legacy_sync_states',
        ] as $table) {
            Schema::dropIfExists($table);
        }
    }
};
