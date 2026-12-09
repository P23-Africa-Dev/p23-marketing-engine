<?php

namespace Tests\SalesEngine;

use App\Models\Organization;
use App\Models\User;
use App\Services\Enrichment\MxRecordChecker;
use App\Support\OrgContext;
use App\Support\Roles;
use Database\Seeders\RoleSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

/**
 * Base class for the test suite ported from the Sales Engine (Smart Leads and
 * Social Listening). Its helpers keep their original names, but every "org"
 * is the marketing engine's single workspace organization and users are
 * marketing staff with a role.
 */
abstract class SalesEngineTestCase extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();

        $this->seed(RoleSeeder::class);

        config([
            'services.youtube.api_key' => null,
            'services.x.bearer_token' => null,
            'services.reddit.client_id' => null,
            'services.reddit.client_secret' => null,
            'services.meta.access_token' => null,
        ]);

        // Tests never touch real DNS: MX lookups hang when the network is flaky.
        $this->app->instance(MxRecordChecker::class, new class extends MxRecordChecker
        {
            public function hasMx(string $domain): bool
            {
                return trim($domain) !== '';
            }
        });
    }

    /**
     * @return array{0: User, 1: Organization}
     */
    protected function createUserWithOrg(array $userAttrs = [], array $orgAttrs = []): array
    {
        $user = User::factory()->create($userAttrs);
        $user->assignRole(Roles::ADMIN);

        $org = OrgContext::workspace();
        $extra = array_diff_key($orgAttrs, array_flip(['name', 'slug']));
        if ($extra !== []) {
            $org->forceFill(array_intersect_key($extra, array_flip([
                'search_limit_monthly', 'outreach_email_limit_monthly', 'enrichment_limit_monthly', 'crm_stale_days',
            ])))->save();
        }

        OrgContext::resolveForUser($user);

        return [$user, $org->fresh()];
    }

    /**
     * @return array{0: User, 1: Organization}
     */
    protected function actingAsOrgMember(?User $user = null, ?Organization $org = null): array
    {
        if (! $user || ! $org) {
            [$user, $org] = $this->createUserWithOrg();
        }

        Sanctum::actingAs($user);

        return [$user, $org];
    }

    /**
     * @return array<string, string>
     */
    protected function orgHeaders(Organization $org): array
    {
        return ['X-Organization-Id' => (string) $org->id];
    }
}
