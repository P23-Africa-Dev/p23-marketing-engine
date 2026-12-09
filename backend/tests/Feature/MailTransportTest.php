<?php

namespace Tests\Feature;

use Illuminate\Mail\Transport\ResendTransport;
use Illuminate\Support\Facades\Mail;
use Tests\TestCase;

/**
 * Production sends email through Resend's HTTPS API (the droplet blocks
 * outbound SMTP), so the Resend transport must always be buildable.
 */
class MailTransportTest extends TestCase
{
    public function test_resend_mailer_is_available(): void
    {
        config(['services.resend.key' => 're_test_key']);

        $this->assertInstanceOf(ResendTransport::class, Mail::mailer('resend')->getSymfonyTransport());
    }
}
