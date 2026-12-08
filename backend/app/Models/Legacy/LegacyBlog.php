<?php

namespace App\Models\Legacy;

use Illuminate\Database\Eloquent\Relations\BelongsTo;

class LegacyBlog extends LegacyModel
{
    protected $table = 'legacy_blogs';

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return array_merge(parent::casts(), [
            'translations' => 'array',
        ]);
    }

    /**
     * @return BelongsTo<LegacyCategory, $this>
     */
    public function category(): BelongsTo
    {
        return $this->belongsTo(LegacyCategory::class, 'category_id', 'legacy_id');
    }
}
