<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Social platform app keys entered in Settings (instead of the server's env
 * file), and the team members an admin asked to do the social setup.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('social_app_credentials', function (Blueprint $t) {
            $t->id();
            $t->string('provider', 20)->unique();
            $t->string('client_id', 500);
            $t->text('client_secret');
            $t->json('options')->nullable();
            $t->string('check_status', 20)->default('ok');
            $t->string('check_message', 500)->nullable();
            $t->timestamp('checked_at')->nullable();
            $t->foreignId('updated_by')->nullable()->constrained('users')->nullOnDelete();
            $t->timestamps();
        });

        Schema::create('social_setup_assignees', function (Blueprint $t) {
            $t->id();
            $t->foreignId('user_id')->unique()->constrained('users')->cascadeOnDelete();
            $t->foreignId('assigned_by')->nullable()->constrained('users')->nullOnDelete();
            $t->string('note', 1000)->nullable();
            $t->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('social_setup_assignees');
        Schema::dropIfExists('social_app_credentials');
    }
};
