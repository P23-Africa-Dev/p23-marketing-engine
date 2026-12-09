<?php

declare(strict_types=1);

namespace App\Models;

use App\Models\Crm\CrmLead;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class CrmEmailThread extends Model
{
    use HasFactory;

    protected $fillable = [
        'company_id',
        'lead_id',
        'gmail_thread_id',
        'subject',
        'snippet',
        'last_message_at',
        'unread_count',
        'message_count',
        'participant_emails',
    ];

    protected function casts(): array
    {
        return [
            'participant_emails' => 'array',
            'last_message_at' => 'datetime',
            'unread_count' => 'integer',
            'message_count' => 'integer',
        ];
    }

    public function company(): BelongsTo
    {
        return $this->belongsTo(Organization::class, 'company_id');
    }

    public function lead(): BelongsTo
    {
        return $this->belongsTo(CrmLead::class, 'lead_id');
    }

    public function messages(): HasMany
    {
        return $this->hasMany(CrmEmailMessage::class, 'thread_id');
    }
}
