<?php

namespace Tests\Factory23\Support;

use App\Models\Organization;
use App\Support\OrgContext;

/**
 * Test shim for the Factory23 suite: "creating a company" returns the
 * marketing engine's single workspace organization (renamed to match), as a
 * Company instance so the suite's typed properties and parameters accept it.
 */
class Company extends Organization
{
    protected $table = 'organizations';

    /**
     * @param  array<string, mixed>  $attributes
     */
    public static function create(array $attributes = []): static
    {
        $org = OrgContext::workspace();
        if (isset($attributes['name'])) {
            $org->forceFill(['name' => (string) $attributes['name']])->save();
        }

        return static::query()->findOrFail($org->id);
    }
}
