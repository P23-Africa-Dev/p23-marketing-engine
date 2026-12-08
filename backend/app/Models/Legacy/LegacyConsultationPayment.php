<?php

namespace App\Models\Legacy;

use Illuminate\Database\Eloquent\Relations\BelongsTo;

class LegacyConsultationPayment extends LegacyModel
{
    protected $table = 'legacy_consultation_payments';

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return array_merge(parent::casts(), [
            'amount' => 'decimal:2',
            'payment_data' => 'array',
            'paid_at' => 'datetime',
        ]);
    }

    /**
     * @return BelongsTo<LegacyConsultationApplication, $this>
     */
    public function application(): BelongsTo
    {
        return $this->belongsTo(LegacyConsultationApplication::class, 'consultation_application_id', 'legacy_id');
    }
}
