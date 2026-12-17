<?php

namespace App\Services\SocialAccounts;

use RuntimeException;

/** A failed call to a social platform. $auth = the token is expired or revoked (reconnect needed). */
class SocialApiException extends RuntimeException
{
    public function __construct(string $message, public readonly bool $auth = false, public readonly ?int $apiCode = null)
    {
        parent::__construct($message);
    }
}
