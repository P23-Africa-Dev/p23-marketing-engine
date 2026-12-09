<?php

namespace App\Services\Outreach;

use RuntimeException;

/**
 * Outreach in the marketing engine is draft-only: AI drafts are generated and
 * stored, but there is no sending stack (domains, inboxes, SMS, WhatsApp).
 */
class OutreachNotConfiguredException extends RuntimeException
{
    public function __construct(string $channel = 'email')
    {
        parent::__construct(
            "Sending {$channel} outreach isn't set up in the Marketing Engine yet. Copy the draft and send it from your own mailbox."
        );
    }
}
