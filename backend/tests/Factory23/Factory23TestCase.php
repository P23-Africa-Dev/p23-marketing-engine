<?php

namespace Tests\Factory23;

use App\Models\User;
use App\Support\Roles;
use Database\Seeders\RoleSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

/**
 * Base class for the CRM email / lead-field suite ported from Factory23.
 * Factory23 tests seed companies and company_users rows; here the company is
 * the single workspace and each company role becomes a marketing role
 * (owner/admin → admin, supervisor → supervisor, agent → staff).
 */
abstract class Factory23TestCase extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed(RoleSeeder::class);

        // Factory23's test environment carried OAuth client credentials.
        config([
            'services.google_mail.client_id' => 'test-google-client',
            'services.google_mail.client_secret' => 'test-google-secret',
            'services.microsoft_mail.client_id' => 'test-microsoft-client',
            'services.microsoft_mail.client_secret' => 'test-microsoft-secret',
            'services.zoho_mail.client_id' => 'test-zoho-client',
            'services.zoho_mail.client_secret' => 'test-zoho-secret',
        ]);
    }

    /**
     * Stand-in for DB::table('company_users')->insert(...).
     *
     * @param  array<string, mixed>|list<array<string, mixed>>  $rows
     */
    protected function insertCompanyUsers(array $rows): bool
    {
        $rows = array_is_list($rows) ? $rows : [$rows];

        foreach ($rows as $row) {
            $user = User::query()->findOrFail($row['user_id']);
            $user->syncRoles([match ($row['role'] ?? 'agent') {
                'owner', 'admin' => Roles::ADMIN,
                'supervisor' => Roles::SUPERVISOR,
                default => Roles::STAFF,
            }]);
        }

        return true;
    }
}
