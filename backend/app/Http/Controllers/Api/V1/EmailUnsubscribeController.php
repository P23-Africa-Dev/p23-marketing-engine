<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Services\EmailAutomation\SuppressionList;
use Illuminate\Http\Request;
use Illuminate\Http\Response;

/**
 * The unsubscribe link at the foot of every sequence email. The link is
 * signed; opening it shows a confirm button (so mail scanners that open links
 * don't unsubscribe anyone), and the button's POST — or a mail app's
 * one-click unsubscribe — adds the address to the suppression list.
 */
class EmailUnsubscribeController extends Controller
{
    public function __construct(private readonly SuppressionList $suppressions) {}

    public function show(Request $request): Response
    {
        if (! $request->hasValidSignature() || ! ($email = SuppressionList::decodeEmail((string) $request->query('e')))) {
            return $this->page('This link is not valid', '<p>The unsubscribe link is incomplete or has been changed. Reply to the email and ask to be removed, and we will do it.</p>', 403);
        }
        if ($this->suppressions->isSuppressed((int) $request->query('o'), $email)) {
            return $this->page('You are unsubscribed', '<p>'.e($email).' will not receive automated emails from P23 Africa.</p>');
        }

        return $this->page('Unsubscribe', '<p>Stop automated emails from P23 Africa to <strong>'.e($email).'</strong>?</p>'
            .'<form method="post" action="'.e($request->fullUrl()).'"><button type="submit">Unsubscribe</button></form>');
    }

    public function confirm(Request $request): Response
    {
        if (! $request->hasValidSignature() || ! ($email = SuppressionList::decodeEmail((string) $request->query('e')))) {
            return $this->page('This link is not valid', '<p>The unsubscribe link is incomplete or has been changed.</p>', 403);
        }
        $this->suppressions->add((int) $request->query('o'), $email, 'unsubscribe', 'Unsubscribe link');

        return $this->page('You are unsubscribed', '<p>'.e($email).' will not receive automated emails from P23 Africa any more.</p>');
    }

    private function page(string $title, string $body, int $status = 200): Response
    {
        $html = '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
            .'<meta name="robots" content="noindex"><title>'.e($title).' · P23 Africa</title>'
            .'<style>body{font-family:system-ui,sans-serif;background:#f8fafc;color:#0f172a;display:flex;min-height:100vh;align-items:center;justify-content:center;margin:0}'
            .'main{background:#fff;border:1px solid #e2e8f0;border-radius:16px;padding:32px;max-width:420px}h1{font-size:20px;margin:0 0 12px}'
            .'button{background:#0f172a;color:#fff;border:0;border-radius:10px;padding:10px 18px;font-size:15px;cursor:pointer}</style></head>'
            .'<body><main><h1>'.e($title).'</h1>'.$body.'</main></body></html>';

        return response($html, $status, ['Content-Type' => 'text/html; charset=UTF-8', 'Cache-Control' => 'no-store', 'X-Robots-Tag' => 'noindex']);
    }
}
