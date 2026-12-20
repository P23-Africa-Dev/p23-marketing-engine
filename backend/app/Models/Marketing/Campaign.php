<?php

namespace App\Models\Marketing;

use App\Models\User;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * A marketing campaign, matched to traffic and leads by its utm_campaign
 * (stored lower case; links are matched without regard to case).
 */
class Campaign extends Model
{
    protected $fillable = [
        'organization_id', 'name', 'utm_campaign', 'engine', 'channel', 'budget_gbp', 'spend_gbp',
        'starts_on', 'ends_on', 'paused', 'owner_id', 'notes',
    ];

    protected function casts(): array
    {
        return [
            'organization_id' => 'integer',
            'budget_gbp' => 'decimal:2',
            'spend_gbp' => 'decimal:2',
            'starts_on' => 'date',
            'ends_on' => 'date',
            'paused' => 'boolean',
        ];
    }

    public function owner(): BelongsTo
    {
        return $this->belongsTo(User::class, 'owner_id');
    }

    /** upcoming | live | paused | completed, from the dates (today in UTC) and the paused switch. */
    public function status(?CarbonImmutable $today = null): string
    {
        $today ??= CarbonImmutable::now('UTC')->startOfDay();
        if ($this->ends_on !== null && $this->ends_on->lt($today)) {
            return 'completed';
        }
        if ($this->paused) {
            return 'paused';
        }
        if ($this->starts_on !== null && $this->starts_on->gt($today)) {
            return 'upcoming';
        }

        return 'live';
    }

    public static function normalizeUtm(string $value): string
    {
        return mb_strtolower(trim($value));
    }
}
