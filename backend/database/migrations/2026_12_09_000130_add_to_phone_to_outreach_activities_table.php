<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** Drafts can target a phone number (SMS / WhatsApp drafts). */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('outreach_activities', function (Blueprint $table) {
            $table->string('to_phone', 32)->nullable()->after('to_email');
        });
    }

    public function down(): void
    {
        Schema::table('outreach_activities', function (Blueprint $table) {
            $table->dropColumn('to_phone');
        });
    }
};
