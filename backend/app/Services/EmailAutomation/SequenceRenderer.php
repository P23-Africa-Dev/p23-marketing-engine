<?php

namespace App\Services\EmailAutomation;

use App\Models\Crm\CrmLead;
use App\Support\CustomerEngines;
use Illuminate\Support\Str;

/**
 * Fills a step's {{variables}} from the lead (guides/email-automation-ai-specs.md §5).
 * An unknown variable, or one the lead has no value for, becomes the fallback
 * written after a pipe ({{first_name|there}}) or else nothing.
 */
class SequenceRenderer
{
    /** Variables the editor offers. */
    public const VARIABLES = ['first_name', 'full_name', 'company_name', 'role_title', 'primary_engine', 'corridor_market', 'owner_name', 'owner_email'];

    /** @return array<string, string> */
    public function variables(CrmLead $lead): array
    {
        $name = trim((string) $lead->name);
        $owner = $lead->relationLoaded('assignee') ? $lead->assignee : $lead->assignee()->first();

        return [
            'first_name' => $name !== '' ? Str::before($name, ' ') : '',
            'full_name' => $name,
            'company_name' => (string) $lead->company_name,
            'role_title' => (string) $lead->position,
            'primary_engine' => $lead->engine ? CustomerEngines::label($lead->engine) : '',
            'corridor_market' => (string) $lead->location,
            'owner_name' => (string) ($owner?->name ?? ''),
            'owner_email' => (string) ($owner?->email ?? ''),
        ];
    }

    public function render(string $template, CrmLead $lead): string
    {
        $vars = $this->variables($lead);

        return (string) preg_replace_callback('/\{\{\s*([a-z_]+)\s*(?:\|\s*([^}]*?)\s*)?\}\}/i', function ($m) use ($vars) {
            $value = $vars[strtolower($m[1])] ?? '';

            return $value !== '' ? $value : ($m[2] ?? '');
        }, $template);
    }
}
