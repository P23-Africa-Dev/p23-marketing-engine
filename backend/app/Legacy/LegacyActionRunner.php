<?php

namespace App\Legacy;

use App\Legacy\Sync\LegacyUpserter;
use App\Models\User;

/**
 * Runs a dashboard action on the old site through the bridge, then applies
 * the result to the mirror immediately (the webhook that follows is then a
 * harmless no-op). Nothing is written locally if the bridge call fails.
 */
class LegacyActionRunner
{
    public function __construct(private readonly LegacyUpserter $upserter) {}

    /**
     * @param  'POST'|'DELETE'  $method
     * @param  array<string, mixed>  $payload
     * @return array<string, mixed> the bridge response
     */
    public function run(User $actor, string $resource, string $method, string $path, array $payload = []): array
    {
        $client = app(BridgeClient::class)->as($actor);

        $response = $method === 'DELETE' ? $client->delete($path) : $client->post($path, $payload);

        if (! empty($response['data']) && is_array($response['data'])) {
            $this->upserter->upsert($resource, [$response['data']]);
        }

        // Batch results, e.g. "resend pending emails" returns every record it touched.
        if (! empty($response['records']) && is_array($response['records'])) {
            $this->upserter->upsert($resource, array_values(array_filter($response['records'], 'is_array')));
        }

        // Child records changed by the same action: {"related": {resource: [records]}}.
        if (! empty($response['related']) && is_array($response['related'])) {
            foreach ($response['related'] as $relatedResource => $records) {
                if (LegacyResources::exists((string) $relatedResource) && is_array($records) && $records !== []) {
                    $this->upserter->upsert((string) $relatedResource, array_values(array_filter($records, 'is_array')));
                }
            }
        }

        if (! empty($response['deleted']) && is_array($response['deleted'])) {
            $this->upserter->delete($resource, $response['deleted']);
        }

        return $response;
    }
}
