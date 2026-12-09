<?php

declare(strict_types=1);

namespace App\Services\Company;

use App\Models\Organization;
use App\Models\User;
use App\Support\OrgContext;
use App\Support\Roles;

/**
 * Adapter for the CRM email and lead-field code ported from Factory23, which
 * resolves a {company, role} pair per request. The marketing engine is
 * single-tenant, so the "company" is always the workspace organization and
 * roles map from marketing roles: admin → owner, supervisor → supervisor,
 * staff → agent (Factory23's own-leads-only role).
 */
class CompanyContextService
{
    /**
     * @return array{company: Organization, role: string}
     */
    public function resolve(User $user, ?int $companyId = null): array
    {
        $organization = OrgContext::get() ?? OrgContext::resolveForUser($user);

        return [
            'company' => $organization,
            'role' => self::roleFor($user),
        ];
    }

    public static function roleFor(User $user): string
    {
        return match ($user->primaryRole()) {
            Roles::ADMIN => 'owner',
            Roles::SUPERVISOR => 'supervisor',
            default => 'agent',
        };
    }
}
