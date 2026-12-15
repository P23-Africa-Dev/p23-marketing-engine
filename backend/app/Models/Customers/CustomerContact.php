<?php

namespace App\Models\Customers;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class CustomerContact extends Model
{
    protected $fillable = [
        'organization_id', 'customer_id', 'name', 'email', 'phone', 'role', 'is_primary', 'email_opt_out',
        'opted_out_at', 'source',
    ];

    protected function casts(): array
    {
        return [
            'organization_id' => 'integer',
            'is_primary' => 'boolean',
            'email_opt_out' => 'boolean',
            'opted_out_at' => 'datetime',
        ];
    }

    public function customer(): BelongsTo
    {
        return $this->belongsTo(Customer::class);
    }
}
