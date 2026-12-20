<?php

namespace App\Models\Insights;

use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Model;

/**
 * A metric that moved well outside its normal range on one day.
 *
 * @property string $metric
 * @property string $label
 * @property string $day Y-m-d (UTC)
 * @property float $value
 * @property float $baseline
 * @property float $expected_low
 * @property float $expected_high
 * @property float $score
 * @property string $direction
 */
class InsightAnomaly extends Model
{
    protected $fillable = ['organization_id', 'metric', 'label', 'day', 'value', 'baseline', 'expected_low', 'expected_high', 'score', 'direction', 'notified_at'];

    protected function casts(): array
    {
        return [
            'value' => 'float',
            'baseline' => 'float',
            'expected_low' => 'float',
            'expected_high' => 'float',
            'score' => 'float',
            'notified_at' => 'datetime',
        ];
    }

    public function dayDate(): CarbonImmutable
    {
        return CarbonImmutable::parse($this->day, 'UTC');
    }

    /** @return array<string, mixed> */
    public function toPayload(): array
    {
        $change = $this->baseline > 0 ? round(($this->value - $this->baseline) / $this->baseline * 100) : null;

        return [
            'id' => $this->id,
            'metric' => $this->metric,
            'label' => $this->label,
            'day' => $this->dayDate()->toDateString(),
            'value' => $this->value,
            'baseline' => round($this->baseline, 1),
            'expectedLow' => round($this->expected_low, 1),
            'expectedHigh' => round($this->expected_high, 1),
            'direction' => $this->direction,
            'changePercent' => $change,
            'summary' => $this->summary(),
        ];
    }

    /** "Website visits were 312 on 18 Dec, against a usual 120 (up 160%)." */
    public function summary(): string
    {
        $usual = number_format($this->baseline, $this->baseline < 10 ? 1 : 0);
        $change = $this->baseline > 0 ? ' ('.($this->direction === 'up' ? 'up ' : 'down ').abs((int) round(($this->value - $this->baseline) / $this->baseline * 100)).'%)' : '';

        return "{$this->label} were ".number_format($this->value).' on '.$this->dayDate()->format('j M').", against a usual {$usual}{$change}.";
    }
}
