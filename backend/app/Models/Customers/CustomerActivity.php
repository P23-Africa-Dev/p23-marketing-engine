<?php

namespace App\Models\Customers;

use App\Models\User;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * A customer timeline entry. `source_ref` makes system and imported entries
 * idempotent per customer.
 */
class CustomerActivity extends Model
{
    /** Types written by the system; they don't count as human engagement. */
    public const SYSTEM_TYPES = ['conversion', 'status_change', 'deal_reopened', 'system'];

    protected $fillable = [
        'organization_id', 'customer_id', 'user_id', 'type', 'title', 'body', 'happened_at', 'source',
        'source_ref', 'meta',
    ];

    protected function casts(): array
    {
        return ['organization_id' => 'integer', 'happened_at' => 'datetime', 'meta' => 'array'];
    }

    public function customer(): BelongsTo
    {
        return $this->belongsTo(Customer::class);
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}
