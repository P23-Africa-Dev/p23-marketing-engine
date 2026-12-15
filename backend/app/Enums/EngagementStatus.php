<?php

declare(strict_types=1);

namespace App\Enums;

enum EngagementStatus: string
{
    case ONBOARDING = 'onboarding';
    case ACTIVE = 'active';
    case COMPLETED = 'completed';
    case EXPIRED = 'expired';
    case CANCELLED = 'cancelled';

    /**
     * @return list<string>
     */
    public static function values(): array
    {
        return array_column(self::cases(), 'value');
    }
}
