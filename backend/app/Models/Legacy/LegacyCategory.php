<?php

namespace App\Models\Legacy;

use Illuminate\Database\Eloquent\Relations\HasMany;

class LegacyCategory extends LegacyModel
{
    protected $table = 'legacy_categories';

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
     * @return HasMany<LegacyBlog, $this>
     */
    public function blogs(): HasMany
    {
        return $this->hasMany(LegacyBlog::class, 'category_id', 'legacy_id');
    }
}
