<?php

namespace App\Services\Crm;

use App\Models\Lead;
use App\Models\Organization;

/**
 * The Sales Engine could push leads to an external Factory23 CRM. The
 * marketing engine keeps its CRM in this same database (see CrmLeadService),
 * so there is never an external CRM to push to.
 */
class ExternalCrmSync
{
    public function canSync(Organization $organization): bool
    {
        return false;
    }

    /**
     * @param  array<string, mixed>  $options
     * @return array<string, mixed>|null
     */
    public function pushLead(Organization $organization, Lead $lead, array $options = []): ?array
    {
        return null;
    }
}
