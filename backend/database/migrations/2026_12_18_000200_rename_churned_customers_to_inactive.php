<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Churn is no longer tracked. A customer with nothing live is "Inactive":
 * the status, its date and the daily snapshot column are renamed, the
 * churned-per-day count is dropped, and past status-change notes reworded.
 */
return new class extends Migration
{
    public function up(): void
    {
        DB::table('customers')->where('status', 'churned')->update(['status' => 'inactive']);
        if (Schema::hasColumn('customers', 'churned_at')) {
            Schema::table('customers', fn (Blueprint $t) => $t->renameColumn('churned_at', 'inactive_at'));
        }

        if (Schema::hasColumn('customer_metrics_daily', 'churned')) {
            Schema::table('customer_metrics_daily', fn (Blueprint $t) => $t->renameColumn('churned', 'inactive'));
        }
        if (Schema::hasColumn('customer_metrics_daily', 'churned_today')) {
            Schema::table('customer_metrics_daily', fn (Blueprint $t) => $t->dropColumn('churned_today'));
        }

        foreach (['title', 'body'] as $column) {
            DB::table('customer_activities')->where('type', 'status_change')->where($column, 'like', '%Churned%')
                ->update([$column => DB::raw("REPLACE({$column}, 'Churned', 'Inactive')")]);
        }
        DB::table('customer_activities')->where('type', 'system')->where('title', 'like', '%has churned%')
            ->update(['title' => DB::raw("REPLACE(title, 'has churned', 'has become inactive')")]);
    }

    public function down(): void
    {
        DB::table('customers')->where('status', 'inactive')->update(['status' => 'churned']);
        if (Schema::hasColumn('customers', 'inactive_at')) {
            Schema::table('customers', fn (Blueprint $t) => $t->renameColumn('inactive_at', 'churned_at'));
        }
        if (Schema::hasColumn('customer_metrics_daily', 'inactive')) {
            Schema::table('customer_metrics_daily', fn (Blueprint $t) => $t->renameColumn('inactive', 'churned'));
        }
        if (! Schema::hasColumn('customer_metrics_daily', 'churned_today')) {
            Schema::table('customer_metrics_daily', fn (Blueprint $t) => $t->unsignedInteger('churned_today')->default(0));
        }
    }
};
