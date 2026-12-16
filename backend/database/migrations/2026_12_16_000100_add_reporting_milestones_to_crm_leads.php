<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Schema;

/**
 * Executive dashboard: when each lead first contacted P23 and reached each
 * funnel stage (see App\Services\Reporting\LeadMilestones). Existing leads
 * are filled from their history.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('crm_leads', function (Blueprint $table) {
            $table->timestamp('acquired_at')->nullable()->after('converted_at');
            $table->timestamp('engaged_at')->nullable()->after('acquired_at');
            $table->timestamp('qualified_at')->nullable()->after('engaged_at');
            $table->index(['organization_id', 'acquired_at']);
        });

        Artisan::call('reporting:backfill-lead-milestones');
    }

    public function down(): void
    {
        Schema::table('crm_leads', function (Blueprint $table) {
            $table->dropIndex(['organization_id', 'acquired_at']);
            $table->dropColumn(['acquired_at', 'engaged_at', 'qualified_at']);
        });
    }
};
