<?php

namespace App\Models\Reports;

use App\Models\User;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** One generated report and its CSV (kept for the history period in Settings). */
class ReportRun extends Model
{
    protected $fillable = [
        'organization_id', 'saved_report_id', 'name', 'kind', 'range', 'trigger', 'status', 'file_path', 'filename',
        'bytes', 'emailed_to', 'error', 'user_id',
    ];

    protected function casts(): array
    {
        return ['organization_id' => 'integer', 'bytes' => 'integer', 'emailed_to' => 'array'];
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}
