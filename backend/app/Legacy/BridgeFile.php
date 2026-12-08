<?php

namespace App\Legacy;

use Illuminate\Http\UploadedFile;

/**
 * Files travel to the old site inside the signed JSON body as base64
 * (see App\Bridge\BridgeUpload on the old site).
 */
final class BridgeFile
{
    /**
     * @return array{name: string, content: string}|null
     */
    public static function encode(?UploadedFile $file): ?array
    {
        if ($file === null) {
            return null;
        }

        return [
            'name' => $file->getClientOriginalName(),
            'content' => base64_encode((string) file_get_contents($file->getRealPath())),
        ];
    }

    /**
     * Normalise translations from either JSON or multipart form input
     * (translations[fr][title]=...) to {locale: {field: value}}.
     *
     * @param  list<string>  $fields
     * @return array<string, array<string, string|null>>
     */
    public static function translations(mixed $input, array $fields): array
    {
        if (is_string($input)) {
            $input = json_decode($input, true);
        }

        $out = [];
        foreach (['fr', 'de', 'nl'] as $locale) {
            foreach ($fields as $field) {
                $value = is_array($input) ? ($input[$locale][$field] ?? null) : null;
                $out[$locale][$field] = is_string($value) ? $value : null;
            }
        }

        return $out;
    }
}
