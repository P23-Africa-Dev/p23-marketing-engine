<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // A day on which a metric moved well outside its normal range (insights:detect-anomalies).
        Schema::create('insight_anomalies', function (Blueprint $table) {
            $table->id();
            $table->foreignId('organization_id')->constrained()->cascadeOnDelete();
            $table->string('metric', 120);
            $table->string('label');
            $table->date('day');
            $table->double('value');
            $table->double('baseline');
            $table->double('expected_low');
            $table->double('expected_high');
            $table->double('score');
            $table->string('direction', 4); // up | down
            $table->timestamp('notified_at')->nullable();
            $table->timestamps();
            $table->unique(['organization_id', 'metric', 'day']);
            $table->index(['organization_id', 'day']);
        });

        // One speed-to-lead alert per lead (insights:speed-to-lead-alerts).
        Schema::create('insight_sla_alerts', function (Blueprint $table) {
            $table->id();
            $table->foreignId('crm_lead_id')->unique()->constrained('crm_leads')->cascadeOnDelete();
            $table->foreignId('notified_user_id')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('alerted_at')->useCurrent();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('insight_sla_alerts');
        Schema::dropIfExists('insight_anomalies');
    }
};
