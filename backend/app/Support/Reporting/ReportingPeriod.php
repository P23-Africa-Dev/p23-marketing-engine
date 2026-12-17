<?php

namespace App\Support\Reporting;

use Carbon\CarbonImmutable;
use InvalidArgumentException;

/**
 * One reporting window, frozen at a single UTC cutoff (docs/dashboard.md,
 * "Computation rules"):
 *
 * - 7d / 30d / 90d: today up to the cutoff plus the preceding N-1 UTC days.
 * - 1y: the current month up to the cutoff plus the preceding 11 months.
 * - The previous window is the same length immediately before, up to the same
 *   elapsed time; the year-earlier window is this one shifted back 12 months.
 * - Charts split the window's dates into 7 consecutive buckets with
 *   boundaries floor(i × days / 7), i = 0…7.
 *
 * Starts are inclusive, ends exclusive. Shared with /analytics.
 */
final class ReportingPeriod
{
    public const RANGES = ['7d', '30d', '90d', '1y'];

    public const BUCKETS = 7;

    private function __construct(
        public readonly string $key,
        public readonly CarbonImmutable $start,
        public readonly CarbonImmutable $end,
        public readonly CarbonImmutable $previousStart,
        public readonly CarbonImmutable $previousEnd,
    ) {}

    /** Accepts 7d|30d|90d|1y in either case (the revenue chart sends 7D…1Y). */
    public static function fromKey(string $key, ?CarbonImmutable $cutoff = null): self
    {
        $key = strtolower(trim($key));
        if (! in_array($key, self::RANGES, true)) {
            throw new InvalidArgumentException("Unknown reporting range [{$key}].");
        }
        $cutoff = ($cutoff ?? CarbonImmutable::now('UTC'))->setTimezone('UTC');

        if ($key === '1y') {
            $start = $cutoff->startOfMonth()->subMonthsNoOverflow(11);

            return new self($key, $start, $cutoff, $start->subYearNoOverflow(), $cutoff->subYearNoOverflow());
        }

        $days = (int) rtrim($key, 'd');
        $start = $cutoff->startOfDay()->subDays($days - 1);

        return new self($key, $start, $cutoff, $start->subDays($days), $cutoff->subDays($days));
    }

    /**
     * Everything since the first record ($first), for the analytics page's
     * "All time". It has no previous window (start = end), so no change is shown.
     */
    public static function allTime(CarbonImmutable $first, ?CarbonImmutable $cutoff = null): self
    {
        $cutoff = ($cutoff ?? CarbonImmutable::now('UTC'))->setTimezone('UTC');
        $start = $first->setTimezone('UTC')->startOfDay();

        return new self('all', $start, $cutoff, $start, $start);
    }

    public function hasPrevious(): bool
    {
        return $this->previousStart->lt($this->previousEnd);
    }

    public static function isValid(?string $key): bool
    {
        return $key !== null && in_array(strtolower(trim($key)), self::RANGES, true);
    }

    /** Calendar dates covered, today included. */
    public function days(): int
    {
        return (int) round(abs($this->start->diffInDays($this->end->startOfDay()))) + 1;
    }

    /** @return array{0: CarbonImmutable, 1: CarbonImmutable} */
    public function previous(): array
    {
        return [$this->previousStart, $this->previousEnd];
    }

    /** @return array{0: CarbonImmutable, 1: CarbonImmutable} */
    public function yearEarlier(): array
    {
        return [$this->start->subYearNoOverflow(), $this->end->subYearNoOverflow()];
    }

    /**
     * Seven consecutive buckets covering the window (the last ends at the cutoff).
     *
     * @return list<array{start: CarbonImmutable, end: CarbonImmutable, previousStart: CarbonImmutable, previousEnd: CarbonImmutable, lastDay: CarbonImmutable}>
     */
    public function buckets(): array
    {
        $days = $this->days();
        $offset = $this->key === '1y' ? 0 : (int) rtrim($this->key, 'd');
        $buckets = [];
        for ($i = 0; $i < self::BUCKETS; $i++) {
            $from = (int) floor($i * $days / self::BUCKETS);
            $to = (int) floor(($i + 1) * $days / self::BUCKETS);
            $start = $this->start->addDays($from);
            $end = $i === self::BUCKETS - 1 ? $this->end : $this->start->addDays($to);
            $buckets[] = [
                'start' => $start,
                'end' => $end,
                'previousStart' => $this->key === '1y' ? $start->subYearNoOverflow() : $start->subDays($offset),
                'previousEnd' => $this->key === '1y' ? $end->subYearNoOverflow() : $end->subDays($offset),
                // The bucket's last calendar day (a bucket may be empty only if days < 7, which never happens).
                'lastDay' => max($start, ($i === self::BUCKETS - 1 ? $this->end->startOfDay() : $this->start->addDays($to - 1))),
            ];
        }

        return $buckets;
    }

    /** Short axis label for a bucket: weekday for 7d, day and month otherwise, month and year for 1y. */
    public function axisLabel(CarbonImmutable $bucketStart): string
    {
        return match ($this->key) {
            '7d' => $bucketStart->format('D'),
            '1y' => $bucketStart->format('M y'),
            default => $bucketStart->format('j M'),
        };
    }

    /** Descriptive label, e.g. "14 Dec 2026" or "2–5 Dec 2026". */
    public function bucketLabel(CarbonImmutable $start, CarbonImmutable $lastDay): string
    {
        if ($start->isSameDay($lastDay)) {
            return $start->format('D j M Y');
        }
        if ($start->isSameMonth($lastDay)) {
            return $start->format('j').'–'.$lastDay->format('j M Y');
        }
        if ($start->isSameYear($lastDay)) {
            return $start->format('j M').' – '.$lastDay->format('j M Y');
        }

        return $start->format('j M Y').' – '.$lastDay->format('j M Y');
    }

    /** Short month span such as "Nov–Dec" (one month alone when the window fits in it). */
    public function monthLabel(): string
    {
        $from = $this->start->format('M');
        $to = $this->end->format('M');
        if ($this->key === '1y') {
            return $this->start->isSameYear($this->end)
                ? $from.'–'.$to.' '.$this->end->format('Y')
                : $this->start->format('M Y').'–'.$this->end->format('M Y');
        }

        return $from === $to ? $to : $from.'–'.$to;
    }

    /** Human description, e.g. "Last 30 days (17 Nov – 16 Dec 2026)". */
    public function description(): string
    {
        $name = match ($this->key) {
            '7d' => 'Last 7 days',
            '30d' => 'Last 30 days',
            '90d' => 'Last 90 days',
            '1y' => 'Last 12 months',
            'all' => 'All time',
        };

        return $name.' ('.$this->bucketLabel($this->start, $this->end->startOfDay()).')';
    }
}
