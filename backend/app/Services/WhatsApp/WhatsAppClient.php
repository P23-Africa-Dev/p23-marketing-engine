<?php

namespace App\Services\WhatsApp;

use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Client\PendingRequest;
use Illuminate\Http\Client\Response;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;

/**
 * Thin client for the WhatsApp Cloud API (Graph API). It never retries a
 * POST on its own: a retried send can deliver twice, so retries belong to
 * the job, which knows whether the message already went out.
 */
class WhatsAppClient
{
    public function isConfigured(): bool
    {
        return (bool) config('whatsapp.enabled')
            && filled(config('whatsapp.phone_number_id'))
            && filled(config('whatsapp.access_token'));
    }

    /**
     * @param  list<string>  $bodyParams  values for {{1}}, {{2}} ...
     * @return string the message id (wamid)
     */
    public function sendTemplate(string $waId, string $name, string $language, array $bodyParams = []): string
    {
        $template = ['name' => $name, 'language' => ['code' => $language]];
        if ($bodyParams !== []) {
            $template['components'] = [[
                'type' => 'body',
                'parameters' => array_map(fn ($v) => ['type' => 'text', 'text' => $this->param((string) $v)], array_values($bodyParams)),
            ]];
        }

        return $this->sendMessage($waId, ['type' => 'template', 'template' => $template]);
    }

    public function sendText(string $waId, string $body, ?string $replyToWamid = null): string
    {
        $payload = ['type' => 'text', 'text' => ['preview_url' => true, 'body' => $body]];
        if ($replyToWamid) {
            $payload['context'] = ['message_id' => $replyToWamid];
        }

        return $this->sendMessage($waId, $payload);
    }

    /**
     * @param  'image'|'document'|'audio'|'video'  $type
     */
    public function sendMediaById(string $waId, string $type, string $mediaId, ?string $caption = null, ?string $filename = null): string
    {
        $media = ['id' => $mediaId];
        if ($caption !== null && $caption !== '' && in_array($type, ['image', 'document', 'video'], true)) {
            $media['caption'] = $caption;
        }
        if ($filename !== null && $type === 'document') {
            $media['filename'] = $filename;
        }

        return $this->sendMessage($waId, ['type' => $type, $type => $media]);
    }

    /** Upload a file to Meta for sending; returns the media id. */
    public function uploadMedia(string $contents, string $mime, string $filename): string
    {
        $response = $this->request()
            ->attach('file', $contents, $filename, ['Content-Type' => $mime])
            ->post($this->url($this->phoneNumberId().'/media'), [
                'messaging_product' => 'whatsapp',
                'type' => $mime,
            ]);
        $id = (string) ($this->json($response)['id'] ?? '');
        if ($id === '') {
            throw new WhatsAppApiException('WhatsApp did not return a media id.');
        }

        return $id;
    }

    /** Blue ticks for an inbound message. */
    public function markRead(string $wamid): void
    {
        $this->json($this->post($this->phoneNumberId().'/messages', [
            'messaging_product' => 'whatsapp',
            'status' => 'read',
            'message_id' => $wamid,
        ]));
    }

    /**
     * @return array<string, mixed>
     */
    public function phoneNumberInfo(): array
    {
        return $this->json($this->get($this->phoneNumberId(), [
            'fields' => 'display_phone_number,verified_name,quality_rating,messaging_limit_tier,status,name_status',
        ]));
    }

    /**
     * Every template on the business account (all pages).
     *
     * @return list<array<string, mixed>>
     */
    public function listTemplates(): array
    {
        $templates = [];
        $after = null;
        for ($page = 0; $page < 20; $page++) {
            $query = ['fields' => 'id,name,status,category,language,components,rejected_reason', 'limit' => 100];
            if ($after) {
                $query['after'] = $after;
            }
            $json = $this->json($this->get($this->wabaId().'/message_templates', $query));
            foreach ((array) ($json['data'] ?? []) as $row) {
                $templates[] = (array) $row;
            }
            $after = $json['paging']['cursors']['after'] ?? null;
            if (! $after || empty($json['paging']['next'])) {
                break;
            }
        }

        return $templates;
    }

    /**
     * @param  array<string, mixed>  $definition  name, language, category, components
     * @return array<string, mixed> { id, status, category }
     */
    public function createTemplate(array $definition): array
    {
        return $this->json($this->post($this->wabaId().'/message_templates', $definition));
    }

    /**
     * Download inbound media. Meta's URLs are short-lived and need the token.
     *
     * @return array{body: string, mime: string}
     */
    public function downloadMedia(string $mediaId): array
    {
        $meta = $this->json($this->get($mediaId, []));
        $url = (string) ($meta['url'] ?? '');
        if ($url === '') {
            throw new WhatsAppApiException('WhatsApp did not return a media URL.');
        }
        try {
            $response = $this->request()->timeout(60)->get($url);
        } catch (ConnectionException $e) {
            throw $this->networkError($e, "Couldn't download the file from WhatsApp. It will be tried again.");
        }
        if (! $response->successful()) {
            throw new WhatsAppApiException('Could not download the media (HTTP '.$response->status().').', WhatsAppApiException::KIND_NETWORK, null, $response->status());
        }

        return ['body' => $response->body(), 'mime' => (string) ($meta['mime_type'] ?? $response->header('Content-Type'))];
    }

    // -----------------------------------------------------------------

    /**
     * @param  array<string, mixed>  $message
     */
    private function sendMessage(string $waId, array $message): string
    {
        $json = $this->json($this->post($this->phoneNumberId().'/messages', array_merge([
            'messaging_product' => 'whatsapp',
            'recipient_type' => 'individual',
            'to' => ltrim($waId, '+'),
        ], $message)));

        $wamid = (string) ($json['messages'][0]['id'] ?? '');
        if ($wamid === '') {
            throw new WhatsAppApiException('WhatsApp accepted the request but returned no message id.');
        }

        return $wamid;
    }

    /** Template parameters may not contain new lines, tabs or 4+ spaces. */
    private function param(string $value): string
    {
        $value = trim(preg_replace('/\s+/', ' ', $value) ?? $value);

        return $value === '' ? '-' : mb_substr($value, 0, 900);
    }

    private function request(): PendingRequest
    {
        if (! $this->isConfigured()) {
            throw new WhatsAppApiException('WhatsApp is not configured.', WhatsAppApiException::KIND_NOT_CONFIGURED);
        }

        return Http::withToken((string) config('whatsapp.access_token'))
            ->acceptJson()
            ->timeout((int) config('whatsapp.timeout', 20));
    }

    /**
     * @param  array<string, mixed>  $payload
     */
    private function post(string $path, array $payload): Response
    {
        try {
            return $this->request()->asJson()->post($this->url($path), $payload);
        } catch (ConnectionException $e) {
            throw $this->networkError($e, "Couldn't reach WhatsApp just now. Please try again shortly.");
        }
    }

    /**
     * @param  array<string, mixed>  $query
     */
    private function get(string $path, array $query): Response
    {
        try {
            // Reads are safe to retry.
            return $this->request()->retry(2, 300, fn ($e) => $e instanceof ConnectionException, false)->get($this->url($path), $query);
        } catch (ConnectionException $e) {
            throw $this->networkError($e, "Couldn't reach WhatsApp just now. Please try again shortly.");
        }
    }

    /**
     * @return array<string, mixed>
     */
    private function json(Response $response): array
    {
        $json = $response->json();
        if (! $response->successful()) {
            throw WhatsAppApiException::fromMeta(is_array($json) ? ($json['error'] ?? null) : null, $response->status());
        }

        return is_array($json) ? $json : [];
    }

    private function url(string $path): string
    {
        return config('whatsapp.base_url').'/'.trim((string) config('whatsapp.graph_version'), '/').'/'.ltrim($path, '/');
    }

    private function phoneNumberId(): string
    {
        return (string) config('whatsapp.phone_number_id');
    }

    private function wabaId(): string
    {
        $id = (string) config('whatsapp.business_account_id');
        if ($id === '') {
            throw new WhatsAppApiException('WHATSAPP_BUSINESS_ACCOUNT_ID is not set.', WhatsAppApiException::KIND_NOT_CONFIGURED);
        }

        return $id;
    }

    /** Logs the technical detail; people only see a plain message. */
    private function networkError(ConnectionException $e, string $message): WhatsAppApiException
    {
        Log::warning('WhatsApp API unreachable', ['error' => $e->getMessage()]);

        return new WhatsAppApiException($message, WhatsAppApiException::KIND_NETWORK);
    }
}
