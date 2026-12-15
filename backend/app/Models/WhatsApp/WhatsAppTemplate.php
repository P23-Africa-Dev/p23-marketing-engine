<?php

namespace App\Models\WhatsApp;

use Illuminate\Database\Eloquent\Model;

/**
 * A message template on the WhatsApp Business Account, mirrored from Meta.
 * Only APPROVED templates can be sent.
 */
class WhatsAppTemplate extends Model
{
    public const STATUS_APPROVED = 'APPROVED';

    protected $table = 'whatsapp_templates';

    protected $fillable = [
        'organization_id', 'meta_template_id', 'name', 'language', 'category', 'status',
        'components', 'variable_count', 'rejected_reason', 'synced_at',
    ];

    protected function casts(): array
    {
        return [
            'organization_id' => 'integer',
            'components' => 'array',
            'variable_count' => 'integer',
            'synced_at' => 'datetime',
        ];
    }

    public function isApproved(): bool
    {
        return $this->status === self::STATUS_APPROVED;
    }

    /** The body text with {{n}} placeholders. */
    public function bodyText(): string
    {
        foreach ((array) $this->components as $component) {
            if (strtoupper((string) ($component['type'] ?? '')) === 'BODY') {
                return (string) ($component['text'] ?? '');
            }
        }

        return '';
    }

    /** @return list<string> */
    public function quickReplies(): array
    {
        $out = [];
        foreach ((array) $this->components as $component) {
            if (strtoupper((string) ($component['type'] ?? '')) !== 'BUTTONS') {
                continue;
            }
            foreach ((array) ($component['buttons'] ?? []) as $button) {
                if (filled($button['text'] ?? null)) {
                    $out[] = (string) $button['text'];
                }
            }
        }

        return $out;
    }

    /**
     * Whether the template has parts this engine cannot fill in (media
     * headers, header variables, URL button variables). Those are listed but
     * cannot be picked for sending.
     */
    public function isSendable(): bool
    {
        foreach ((array) $this->components as $component) {
            $type = strtoupper((string) ($component['type'] ?? ''));
            if ($type === 'HEADER') {
                $format = strtoupper((string) ($component['format'] ?? 'TEXT'));
                if ($format !== 'TEXT' || str_contains((string) ($component['text'] ?? ''), '{{')) {
                    return false;
                }
            }
            if ($type === 'BUTTONS') {
                foreach ((array) ($component['buttons'] ?? []) as $button) {
                    if (str_contains((string) ($button['url'] ?? ''), '{{')) {
                        return false;
                    }
                }
            }
        }

        return true;
    }

    /**
     * Positional placeholders in the body ({{1}}, {{2}} ...).
     */
    public static function countVariables(string $text): int
    {
        preg_match_all('/\{\{\s*(\d+)\s*\}\}/', $text, $matches);

        return $matches[1] === [] ? 0 : max(array_map('intval', $matches[1]));
    }

    /**
     * @param  array<int|string, string>  $values  keyed by position (1-based)
     */
    public function render(array $values): string
    {
        return preg_replace_callback('/\{\{\s*(\d+)\s*\}\}/', function ($m) use ($values) {
            return (string) ($values[(int) $m[1]] ?? $values[(string) $m[1]] ?? $m[0]);
        }, $this->bodyText()) ?? '';
    }

    /**
     * @return array<string, mixed>
     */
    public function toApi(): array
    {
        return [
            'id' => $this->id,
            'name' => $this->name,
            'language' => $this->language,
            'category' => $this->category,
            'status' => $this->status,
            'body' => $this->bodyText(),
            'buttons' => $this->quickReplies(),
            'variable_count' => $this->variable_count,
            'sendable' => $this->isApproved() && $this->isSendable(),
            'rejected_reason' => $this->rejected_reason,
        ];
    }
}
