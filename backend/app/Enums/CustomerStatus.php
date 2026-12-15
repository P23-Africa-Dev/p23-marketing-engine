<?php

declare(strict_types=1);

namespace App\Enums;

enum CustomerStatus: string
{
    case ONBOARDING = 'onboarding';
    case ACTIVE = 'active';
    case RENEWAL_DUE = 'renewal_due';
    case AT_RISK = 'at_risk';
    case CHURNED = 'churned';

    /**
     * @return list<string>
     */
    public static function values(): array
    {
        return array_column(self::cases(), 'value');
    }

    public function label(): string
    {
        return match ($this) {
            self::ONBOARDING => 'Onboarding',
            self::ACTIVE => 'Active',
            self::RENEWAL_DUE => 'Renewal due',
            self::AT_RISK => 'At risk',
            self::CHURNED => 'Churned',
        };
    }
}
