<?php

namespace Tests\Unit\Reporting;

use App\Support\Reporting\Format;
use PHPUnit\Framework\TestCase;

class FormatTest extends TestCase
{
    public function test_delta_handles_zero_priors_and_rounds_to_two_places(): void
    {
        $this->assertSame(50.0, Format::delta(150, 100));
        $this->assertSame(-33.33, Format::delta(2, 3));
        $this->assertSame(100.0, Format::delta(5, 0));
        $this->assertSame(-100.0, Format::delta(-5, 0));
        $this->assertSame(0.0, Format::delta(0, 0));
        $this->assertSame(66.67, Format::delta(-1, -3));
    }

    public function test_whole_delta_matches_the_metrics_cards(): void
    {
        $this->assertSame(50, Format::wholeDelta(3, 2));
        $this->assertSame(100, Format::wholeDelta(4, 0));
        $this->assertSame(0, Format::wholeDelta(0, 0));
        $this->assertSame(-67, Format::wholeDelta(1, 3));
    }

    public function test_shares_add_up_to_exactly_100(): void
    {
        $shares = Format::shares(['a' => 1, 'b' => 1, 'c' => 1]);
        $this->assertSame(100.0, round(array_sum($shares), 2));
        $this->assertSame(['a' => 0.0, 'b' => 0.0], Format::shares(['a' => 0, 'b' => 0]));
    }

    public function test_money_and_percent_labels(): void
    {
        $this->assertSame('£1,235', Format::gbp(1234.6));
        $this->assertSame('-£50', Format::gbp(-50));
        $this->assertSame('+£10', Format::signedGbp(10));
        $this->assertSame('£0', Format::signedGbp(0));
        $this->assertSame('12.5%', Format::percent(12.5));
        $this->assertSame('12%', Format::percent(12.0));
        $this->assertSame('+3%', Format::signedPercent(3));
        $this->assertSame('-3%', Format::signedPercent(-3));
    }
}
