<?php

namespace App\Models\Customers;

use Illuminate\Database\Eloquent\Model;

class CustomerMetricsDaily extends Model
{
    protected $table = 'customer_metrics_daily';

    protected $fillable = [
        'organization_id', 'date', 'total', 'active', 'onboarding', 'renewal_due', 'at_risk', 'churned',
        'new_customers', 'churned_today', 'total_ltv_usd', 'avg_ltv_usd', 'engine_counts',
    ];

    protected function casts(): array
    {
        return [
            'date' => 'date',
            'total_ltv_usd' => 'decimal:2',
            'avg_ltv_usd' => 'decimal:2',
            'engine_counts' => 'array',
        ];
    }
}
