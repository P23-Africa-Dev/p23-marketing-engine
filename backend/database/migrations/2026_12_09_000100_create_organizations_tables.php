<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * The Smart Leads / Social Listening / CRM modules were ported from the Sales
 * Engine, which scopes every row by organization_id. The marketing engine is
 * single-tenant, so this table holds one row: the workspace organization
 * (see App\Support\OrgContext::workspace()).
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('organizations', function (Blueprint $table) {
            $table->id();
            $table->string('name');
            $table->string('slug')->unique();
            $table->unsignedInteger('search_limit_monthly')->nullable();
            $table->unsignedInteger('outreach_email_limit_monthly')->nullable();
            $table->unsignedInteger('enrichment_limit_monthly')->nullable();
            $table->unsignedInteger('crm_stale_days')->nullable();
            $table->timestamps();
        });

        Schema::create('organization_users', function (Blueprint $table) {
            $table->id();
            $table->foreignId('organization_id')->constrained()->cascadeOnDelete();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->string('role', 32)->default('member'); // owner|admin|member
            $table->timestamps();
            $table->unique(['organization_id', 'user_id']);
            $table->index(['user_id', 'organization_id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('organization_users');
        Schema::dropIfExists('organizations');
    }
};
