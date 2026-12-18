<?php

use App\Support\Crm\LeadOrigin;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * One stored "where did this lead come from" (LeadOrigin), filled for every
 * existing lead from its capture method and source.
 */
return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasColumn('crm_leads', 'origin')) {
            Schema::table('crm_leads', function (Blueprint $table) {
                $table->string('origin', 40)->nullable()->after('capture_method');
                $table->index(['organization_id', 'origin']);
            });
        }

        DB::table('crm_leads')->select(['id', 'source', 'capture_method'])->orderBy('id')
            ->chunkById(500, function ($leads) {
                foreach ($leads->groupBy(fn ($l) => LeadOrigin::resolve($l->source, $l->capture_method)) as $origin => $group) {
                    DB::table('crm_leads')->whereIn('id', $group->pluck('id'))->update(['origin' => $origin]);
                }
            });
    }

    public function down(): void
    {
        Schema::table('crm_leads', function (Blueprint $table) {
            $table->dropIndex(['organization_id', 'origin']);
            $table->dropColumn('origin');
        });
    }
};
