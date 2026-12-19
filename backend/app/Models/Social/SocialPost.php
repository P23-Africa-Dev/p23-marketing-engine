<?php

namespace App\Models\Social;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** A post or video on a connected account, with its latest lifetime figures. */
class SocialPost extends Model
{
    protected $fillable = ['social_account_id', 'external_id', 'url', 'link_url', 'utm_campaign', 'utm_content', 'format', 'title', 'published_at', 'metrics', 'synced_at'];

    protected function casts(): array
    {
        return ['published_at' => 'datetime', 'synced_at' => 'datetime', 'metrics' => 'array'];
    }

    public function account(): BelongsTo
    {
        return $this->belongsTo(SocialAccount::class, 'social_account_id');
    }
}
