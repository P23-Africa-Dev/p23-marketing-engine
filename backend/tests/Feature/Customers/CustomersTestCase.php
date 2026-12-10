<?php

namespace Tests\Feature\Customers;

use App\Models\User;
use App\Support\Roles;
use Database\Seeders\RoleSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

abstract class CustomersTestCase extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed(RoleSeeder::class);
    }

    protected function user(string $role = Roles::ADMIN, string $name = 'Ada'): User
    {
        $user = User::factory()->create(['name' => $name]);
        $user->assignRole($role);

        return $user;
    }

    protected function as(User $user): static
    {
        Sanctum::actingAs($user);

        return $this;
    }

    /**
     * @param  array<string, mixed>  $payload
     * @return array<string, mixed>
     */
    protected function createLead(array $payload = []): array
    {
        return $this->postJson('/api/v1/crm/leads', array_merge([
            'name' => 'Folake Adeyemi',
            'email' => 'f.adeyemi@techglobal.ng',
            'phone' => '+234 801 234 5678',
            'company_name' => 'TechGlobal Ltd',
            'website' => 'https://www.techglobal.ng',
            'location' => 'Lagos, Nigeria',
            'industry' => 'Fintech',
            'position' => 'CFO',
            'budget_amount' => 18000,
            'budget_currency' => 'usd',
        ], $payload))->assertCreated()->json('data.lead');
    }

    /**
     * @return array<string, mixed>
     */
    protected function winLead(int $id): array
    {
        return $this->patchJson("/api/v1/crm/leads/{$id}", ['status' => 'converted'])->assertOk()->json('data.lead');
    }
}
