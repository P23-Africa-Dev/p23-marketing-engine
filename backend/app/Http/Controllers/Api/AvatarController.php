<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use Illuminate\Support\Facades\Storage;
use Symfony\Component\HttpFoundation\Response;

/**
 * Serves profile photos from the public disk through the API, so they load
 * without a public/storage symlink (the Docker image does not create one).
 * Public on purpose: <img> tags cannot send a bearer token, and the stored
 * names are random.
 */
class AvatarController extends Controller
{
    public function __invoke(string $file): Response
    {
        $path = 'avatars/'.$file;
        $disk = Storage::disk('public');

        abort_unless($disk->exists($path), 404);

        return $disk->response($path, null, [
            'Cache-Control' => 'public, max-age=31536000, immutable',
            'X-Content-Type-Options' => 'nosniff',
        ]);
    }
}
