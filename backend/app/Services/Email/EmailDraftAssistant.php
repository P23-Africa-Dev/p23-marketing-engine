<?php

declare(strict_types=1);

namespace App\Services\Email;

use App\Models\Crm\CrmLead;
use App\Models\Organization;
use App\Services\Llm\GlmClient;
use RuntimeException;

/**
 * Improves or rewrites a CRM email draft with the outreach model
 * (the compose panel's "Enhance" and "Regenerate" buttons).
 */
class EmailDraftAssistant
{
    public function __construct(private readonly GlmClient $glm) {}

    public function isAvailable(): bool
    {
        return $this->glm->isConfigured();
    }

    /**
     * @return array{subject: string, body_text: string}
     */
    public function assist(string $mode, ?CrmLead $lead, ?string $subject, ?string $body, ?string $note, ?string $senderName, ?Organization $organization): array
    {
        $task = $mode === 'enhance'
            ? 'Improve the draft below. Keep its core message, facts and any links; fix grammar; make it clearer and more persuasive.'
            : 'Write a new email for this lead. Use the current draft only as a hint about intent.';

        $context = array_filter([
            'sender_name' => $senderName,
            'sender_company' => 'P23 Africa, which helps companies enter and grow in African markets',
            'lead_name' => $lead?->name,
            'lead_company' => $lead?->company_name,
            'lead_position' => $lead?->position,
            'lead_industry' => $lead?->industry,
            'lead_summary' => $lead?->summary ? mb_substr((string) $lead->summary, 0, 1200) : null,
            'current_subject' => $subject,
            'current_body' => $body,
            'instructions' => $note,
        ], fn ($v) => $v !== null && $v !== '');

        $result = $this->glm->chatJson([
            [
                'role' => 'system',
                'content' => 'You write B2B sales emails for P23 Africa. '.$task
                    .' Plain text only, no markdown. Never invent facts, prices, names or links that are not in the context. '
                    .'Sign off with the sender name when given. Return JSON: {"subject":"...","body_text":"..."}.',
            ],
            ['role' => 'user', 'content' => json_encode($context, JSON_UNESCAPED_UNICODE)],
        ], 'outreach', $organization, ['timeout' => 45]);

        $newSubject = trim((string) ($result['subject'] ?? ''));
        $newBody = trim((string) ($result['body_text'] ?? ''));
        if ($newBody === '') {
            throw new RuntimeException('The AI returned an empty draft.');
        }

        return [
            'subject' => mb_substr($newSubject !== '' ? $newSubject : (string) $subject, 0, 250),
            'body_text' => $newBody,
        ];
    }
}
