<?php

declare(strict_types=1);

namespace App\Support;

/**
 * Factory23 accepted numeric or public company ids. The marketing engine has
 * a single workspace and ignores the company id, so any value resolves to it.
 */
final class CompanyContextIdResolver
{
    public static function resolveForValidation(mixed $companyId): mixed
    {
        return self::resolveForController($companyId);
    }

    public static function resolveForController(mixed $companyId): ?int
    {
        return OrgContext::get()?->id;
    }
}
