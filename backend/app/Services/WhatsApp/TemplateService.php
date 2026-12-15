<?php

namespace App\Services\WhatsApp;

use App\Models\WhatsApp\WhatsAppSetting;
use App\Models\WhatsApp\WhatsAppTemplate;

/**
 * Mirrors the business account's message templates and submits the
 * built-in enquiry template for approval.
 */
class TemplateService
{
    public function __construct(private readonly WhatsAppClient $client) {}

    /**
     * @return int templates stored
     */
    public function sync(int $organizationId): int
    {
        $count = 0;
        foreach ($this->client->listTemplates() as $row) {
            $this->store($organizationId, $row);
            $count++;
        }

        return $count;
    }

    /**
     * Submit (or re-use) the starter template and select it for welcomes.
     */
    public function createStarter(int $organizationId): WhatsAppTemplate
    {
        $definition = (array) config('whatsapp.starter_template');
        $existing = WhatsAppTemplate::query()->where('organization_id', $organizationId)
            ->where('name', $definition['name'])->where('language', $definition['language'])->first();

        if (! $existing || in_array($existing->status, ['REJECTED', 'DISABLED'], true)) {
            $components = [[
                'type' => 'BODY',
                'text' => $definition['body'],
                'example' => ['body_text' => [$definition['examples']]],
            ]];
            if (! empty($definition['buttons'])) {
                $components[] = [
                    'type' => 'BUTTONS',
                    'buttons' => array_map(fn ($text) => ['type' => 'QUICK_REPLY', 'text' => $text], $definition['buttons']),
                ];
            }

            try {
                $response = $this->client->createTemplate([
                    'name' => $definition['name'],
                    'language' => $definition['language'],
                    'category' => $definition['category'],
                    'components' => $components,
                ]);
            } catch (WhatsAppApiException $e) {
                // Already on the account (e.g. created by an earlier attempt): pull it in.
                if (str_contains(mb_strtolower($e->getMessage()), 'already exists') || $e->metaCode === 100) {
                    $this->sync($organizationId);
                    $existing = WhatsAppTemplate::query()->where('organization_id', $organizationId)
                        ->where('name', $definition['name'])->where('language', $definition['language'])->first();
                    if ($existing) {
                        return $this->select($organizationId, $existing, $definition['variable_map']);
                    }
                }
                throw $e;
            }

            $existing = $this->store($organizationId, [
                'id' => $response['id'] ?? null,
                'name' => $definition['name'],
                'language' => $definition['language'],
                'category' => $response['category'] ?? $definition['category'],
                'status' => $response['status'] ?? 'PENDING',
                'components' => $components,
            ]);
        }

        return $this->select($organizationId, $existing, $definition['variable_map']);
    }

    /**
     * @param  array<string, mixed>  $row  Meta's template object
     */
    private function store(int $organizationId, array $row): WhatsAppTemplate
    {
        $components = (array) ($row['components'] ?? []);
        $body = '';
        foreach ($components as $component) {
            if (strtoupper((string) ($component['type'] ?? '')) === 'BODY') {
                $body = (string) ($component['text'] ?? '');
            }
        }
        $reason = (string) ($row['rejected_reason'] ?? '');

        return WhatsAppTemplate::query()->updateOrCreate([
            'organization_id' => $organizationId,
            'name' => (string) $row['name'],
            'language' => (string) $row['language'],
        ], [
            'meta_template_id' => isset($row['id']) ? (string) $row['id'] : null,
            'category' => isset($row['category']) ? strtoupper((string) $row['category']) : null,
            'status' => strtoupper((string) ($row['status'] ?? 'PENDING')),
            'components' => $components,
            'variable_count' => WhatsAppTemplate::countVariables($body),
            'rejected_reason' => $reason !== '' && strtoupper($reason) !== 'NONE' ? $reason : null,
            'synced_at' => now(),
        ]);
    }

    /**
     * @param  array<string, string>  $variableMap
     */
    private function select(int $organizationId, WhatsAppTemplate $template, array $variableMap): WhatsAppTemplate
    {
        $settings = WhatsAppSetting::for($organizationId);
        if (! $settings->greeting_template_id) {
            $settings->forceFill([
                'greeting_template_id' => $template->id,
                'greeting_variable_map' => $variableMap,
            ])->save();
        }

        return $template;
    }
}
