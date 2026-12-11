<?php

namespace App\Services\Outreach;

class WhatsAppNotConfiguredException extends OutreachNotConfiguredException
{
    public function __construct()
    {
        parent::__construct('WhatsApp');
    }
}
