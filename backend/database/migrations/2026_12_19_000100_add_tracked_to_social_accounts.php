<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Whether a connected account counts in Analytics. One sign-in can share
 * several Pages, organisations or channels; only the ones that belong to P23
 * are tracked. Accounts already connected stay tracked.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('social_accounts', function (Blueprint $t) {
            $t->boolean('tracked')->default(true)->after('status')->index();
        });
    }

    public function down(): void
    {
        Schema::table('social_accounts', function (Blueprint $t) {
            $t->dropIndex(['tracked']);
            $t->dropColumn('tracked');
        });
    }
};
