<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * P23's own connected social accounts and the figures synced from them.
 * Tokens are stored encrypted (model casts).
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('social_accounts', function (Blueprint $t) {
            $t->id();
            $t->string('provider', 20);
            $t->string('platform', 20)->index();
            $t->string('external_id', 191);
            $t->string('name')->nullable();
            $t->string('handle')->nullable();
            $t->string('url', 500)->nullable();
            $t->text('access_token')->nullable();
            $t->text('refresh_token')->nullable();
            $t->timestamp('token_expires_at')->nullable();
            $t->json('scopes')->nullable();
            $t->string('status', 20)->default('connected');
            $t->timestamp('last_synced_at')->nullable();
            $t->text('last_error')->nullable();
            $t->json('meta')->nullable();
            $t->foreignId('connected_by')->nullable()->constrained('users')->nullOnDelete();
            $t->timestamps();
            $t->unique(['platform', 'external_id']);
        });

        Schema::create('social_account_metrics', function (Blueprint $t) {
            $t->id();
            $t->foreignId('social_account_id')->constrained()->cascadeOnDelete();
            $t->date('date');
            $t->string('metric', 40);
            $t->decimal('value', 20, 4);
            $t->timestamps();
            $t->unique(['social_account_id', 'date', 'metric']);
            $t->index(['metric', 'date']);
        });

        Schema::create('social_posts', function (Blueprint $t) {
            $t->id();
            $t->foreignId('social_account_id')->constrained()->cascadeOnDelete();
            $t->string('external_id', 191);
            $t->string('url', 1000)->nullable();
            $t->string('format', 40)->nullable();
            $t->text('title')->nullable();
            $t->timestamp('published_at')->nullable()->index();
            $t->json('metrics')->nullable();
            $t->timestamp('synced_at')->nullable();
            $t->timestamps();
            $t->unique(['social_account_id', 'external_id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('social_posts');
        Schema::dropIfExists('social_account_metrics');
        Schema::dropIfExists('social_accounts');
    }
};
