<?php

namespace App\Jobs;

use App\Models\WhatsApp\WhatsAppMessage;
use App\Services\WhatsApp\WhatsAppApiException;
use App\Services\WhatsApp\WhatsAppClient;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Bus\Dispatchable;
use Illuminate\Queue\InteractsWithQueue;
use Illuminate\Queue\SerializesModels;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;

/**
 * Copies an inbound photo, document or voice note to private storage:
 * Meta's media links expire within minutes and need the access token.
 */
class DownloadWhatsAppMediaJob implements ShouldQueue
{
    use Dispatchable, InteractsWithQueue, Queueable, SerializesModels;

    public int $tries = 3;

    public int $timeout = 120;

    /** Larger files stay on Meta (WhatsApp keeps media for 30 days). */
    private const MAX_BYTES = 25 * 1024 * 1024;

    public function __construct(public int $messageId)
    {
        $this->onQueue((string) config('whatsapp.queue', 'default'));
        $this->afterCommit();
    }

    /**
     * @return list<int>
     */
    public function backoff(): array
    {
        return [30, 120];
    }

    public function handle(WhatsAppClient $client): void
    {
        $message = WhatsAppMessage::query()->find($this->messageId);
        $media = (array) ($message?->media ?? []);
        if (! $message || empty($media['meta_id']) || ! empty($media['path'])) {
            return;
        }

        try {
            $file = $client->downloadMedia((string) $media['meta_id']);
        } catch (WhatsAppApiException $e) {
            if ($e->retryable()) {
                throw $e;
            }
            $message->forceFill(['media' => array_merge($media, ['error' => $e->getMessage()])])->save();

            return;
        }
        if (strlen($file['body']) > self::MAX_BYTES) {
            $message->forceFill(['media' => array_merge($media, ['error' => 'File too large to keep.'])])->save();

            return;
        }

        $mime = (string) ($media['mime'] ?? $file['mime']);
        $extension = self::extension($mime, $media['filename'] ?? null);
        $disk = (string) config('whatsapp.media_disk', 'local');
        $path = 'whatsapp/inbound/'.now()->format('Y/m').'/'.Str::uuid().($extension ? '.'.$extension : '');
        Storage::disk($disk)->put($path, $file['body']);

        $message->forceFill(['media' => array_merge($media, [
            'disk' => $disk,
            'path' => $path,
            'mime' => $mime,
            'size' => strlen($file['body']),
        ])])->save();
    }

    private static function extension(string $mime, ?string $filename): ?string
    {
        if ($filename && ($ext = pathinfo($filename, PATHINFO_EXTENSION))) {
            return Str::lower(preg_replace('/[^a-z0-9]/i', '', $ext) ?: '') ?: null;
        }

        return match (strtok($mime, ';')) {
            'image/jpeg' => 'jpg',
            'image/png' => 'png',
            'image/webp' => 'webp',
            'audio/ogg' => 'ogg',
            'audio/mpeg' => 'mp3',
            'audio/mp4', 'audio/aac' => 'm4a',
            'video/mp4' => 'mp4',
            'application/pdf' => 'pdf',
            default => null,
        };
    }
}
