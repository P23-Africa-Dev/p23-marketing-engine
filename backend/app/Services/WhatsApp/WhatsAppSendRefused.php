<?php

namespace App\Services\WhatsApp;

use RuntimeException;

/**
 * A send that must not happen (window closed, opted out, not on WhatsApp,
 * template not approved). The message is user-facing.
 */
class WhatsAppSendRefused extends RuntimeException
{
    public function __construct(string $message, public readonly string $reason = 'refused')
    {
        parent::__construct($message);
    }
}
