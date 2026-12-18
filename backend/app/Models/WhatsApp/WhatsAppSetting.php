<?php

namespace App\Models\WhatsApp;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class WhatsAppSetting extends Model
{
    /** Legacy intake resources that can trigger the welcome message. */
    public const GREETING_SOURCES = ['contact_submissions', 'quiz_submissions', 'consultation_applications', 'brn_submissions'];

    /** Lead fields a template variable can be filled from. */
    public const VARIABLE_FIELDS = ['first_name', 'full_name', 'company', 'enquiry_topic', 'rep_first_name'];

    protected $table = 'whatsapp_settings';

    protected $fillable = [
        'organization_id', 'greeting_enabled', 'greeting_template_id', 'greeting_variable_map',
        'greeting_sources', 'notify_rep_on_reply', 'paused_at', 'paused_reason', 'number_info',
        'number_info_synced_at', 'last_alert_at',
    ];

    protected function casts(): array
    {
        return [
            'organization_id' => 'integer',
            'greeting_enabled' => 'boolean',
            'greeting_template_id' => 'integer',
            'greeting_variable_map' => 'array',
            'greeting_sources' => 'array',
            'notify_rep_on_reply' => 'boolean',
            'paused_at' => 'datetime',
            'number_info' => 'array',
            'number_info_synced_at' => 'datetime',
            'last_alert_at' => 'datetime',
        ];
    }

    public static function for(int $organizationId): self
    {
        return self::query()->firstOrCreate(['organization_id' => $organizationId], [
            'greeting_enabled' => false,
            'greeting_sources' => ['contact_submissions'],
            'notify_rep_on_reply' => true,
        ]);
    }

    public function template(): BelongsTo
    {
        return $this->belongsTo(WhatsAppTemplate::class, 'greeting_template_id');
    }

    /** @return list<string> */
    public function sources(): array
    {
        return array_values(array_intersect((array) ($this->greeting_sources ?? ['contact_submissions']), self::GREETING_SOURCES));
    }

    public function isPaused(): bool
    {
        return $this->paused_at !== null;
    }
}
