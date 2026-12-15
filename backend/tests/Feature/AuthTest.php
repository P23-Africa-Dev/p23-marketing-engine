<?php

namespace Tests\Feature;

use App\Models\User;
use App\Support\Roles;
use Database\Seeders\RoleSeeder;
use Illuminate\Auth\Notifications\ResetPassword;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\Password;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class AuthTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed(RoleSeeder::class);
    }

    private function makeUser(string $role = Roles::ADMIN, array $attributes = []): User
    {
        $user = User::factory()->create(array_merge(['email' => 'ada@p23africa.com'], $attributes));
        $user->assignRole($role);

        return $user;
    }

    public function test_health_endpoint_reports_ok(): void
    {
        $this->getJson('/api/v1/health')
            ->assertOk()
            ->assertJson(['status' => 'ok', 'database' => 'ok']);
    }

    public function test_login_returns_token_user_and_organization(): void
    {
        $this->makeUser(Roles::ADMIN);

        $response = $this->postJson('/api/v1/auth/login', [
            'email' => 'ADA@p23africa.com',
            'password' => 'password',
        ]);

        $response->assertOk()
            ->assertJsonStructure([
                'token', 'token_type', 'expires_at',
                'user' => ['id', 'name', 'email', 'email_verified', 'avatar_url', 'role', 'roles', 'organization_role'],
                'organization' => ['id', 'name', 'slug', 'role', 'onboarding_completed'],
            ])
            ->assertJsonPath('token_type', 'Bearer')
            ->assertJsonPath('user.role', 'admin')
            ->assertJsonPath('user.organization_role', 'owner')
            ->assertJsonPath('organization.name', 'P23 Africa');

        $this->assertNotNull(User::first()->last_login_at);
    }

    public function test_login_rejects_wrong_password(): void
    {
        $this->makeUser();

        $this->postJson('/api/v1/auth/login', ['email' => 'ada@p23africa.com', 'password' => 'nope'])
            ->assertStatus(422)
            ->assertJsonValidationErrors('email');
    }

    public function test_suspended_user_cannot_log_in(): void
    {
        $this->makeUser(Roles::STAFF, ['status' => User::STATUS_SUSPENDED]);

        $this->postJson('/api/v1/auth/login', ['email' => 'ada@p23africa.com', 'password' => 'password'])
            ->assertForbidden()
            ->assertJsonPath('code', 'account_suspended');
    }

    public function test_me_requires_a_token(): void
    {
        $this->getJson('/api/v1/auth/me')
            ->assertUnauthorized()
            ->assertJsonPath('code', 'unauthenticated');
    }

    public function test_me_returns_user_and_workspace(): void
    {
        $user = $this->makeUser(Roles::SUPERVISOR);
        $token = $user->createToken('test')->plainTextToken;

        $this->withToken($token)->getJson('/api/v1/auth/me')
            ->assertOk()
            ->assertJsonPath('user.email', 'ada@p23africa.com')
            ->assertJsonPath('user.organization_role', 'admin')
            ->assertJsonPath('current_organization.role', 'admin')
            ->assertJsonPath('onboarding_completed', true)
            ->assertJsonCount(1, 'organizations');
    }

    public function test_suspended_user_token_is_rejected_and_revoked(): void
    {
        $user = $this->makeUser();
        $token = $user->createToken('test')->plainTextToken;
        $user->update(['status' => User::STATUS_SUSPENDED]);

        $this->withToken($token)->getJson('/api/v1/auth/me')->assertForbidden();
        $this->assertSame(0, $user->tokens()->count());
    }

    public function test_logout_revokes_current_token(): void
    {
        $user = $this->makeUser();
        $token = $user->createToken('test')->plainTextToken;

        $this->withToken($token)->postJson('/api/v1/auth/logout')->assertOk();

        $this->assertSame(0, $user->tokens()->count());
    }

    public function test_profile_update_with_name_and_avatar(): void
    {
        Storage::fake('public');
        $user = $this->makeUser();
        $token = $user->createToken('test')->plainTextToken;

        $this->withToken($token)->post('/api/v1/auth/me', [
            'name' => 'Ada Lovelace',
            'avatar' => UploadedFile::fake()->image('me.png', 100, 100),
        ], ['Accept' => 'application/json'])
            ->assertOk()
            ->assertJsonPath('user.name', 'Ada Lovelace');

        $user->refresh();
        $this->assertNotNull($user->avatar_path);
        Storage::disk('public')->assertExists($user->avatar_path);
    }

    public function test_avatar_url_is_served_through_the_api_without_a_storage_symlink(): void
    {
        Storage::fake('public');
        $user = $this->makeUser();
        $token = $user->createToken('test')->plainTextToken;

        $url = $this->withToken($token)->post('/api/v1/auth/me', [
            'avatar' => UploadedFile::fake()->image('me.png', 64, 64),
        ], ['Accept' => 'application/json'])->assertOk()->json('user.avatar_url');

        $this->assertStringContainsString('/api/v1/avatars/', $url);
        $this->get(parse_url($url, PHP_URL_PATH))
            ->assertOk()
            ->assertHeader('Content-Type', 'image/png');

        // A replaced photo is deleted, and unknown or unsafe names are not served.
        $this->withToken($token)->post('/api/v1/auth/me', [
            'avatar' => UploadedFile::fake()->image('new.jpg', 64, 64),
        ], ['Accept' => 'application/json'])->assertOk();
        $this->get(parse_url($url, PHP_URL_PATH))->assertNotFound();
        $this->get('/api/v1/avatars/missing.png')->assertNotFound();
        $this->get('/api/v1/avatars/..%2F.env')->assertNotFound();
    }

    public function test_change_password_requires_current_password_and_revokes_other_tokens(): void
    {
        $user = $this->makeUser();
        $other = $user->createToken('other-device')->plainTextToken;
        $token = $user->createToken('this-device')->plainTextToken;

        $this->withToken($token)->putJson('/api/v1/auth/password', [
            'current_password' => 'wrong',
            'password' => 'new-password-123',
            'password_confirmation' => 'new-password-123',
        ])->assertStatus(422)->assertJsonValidationErrors('current_password');

        $this->withToken($token)->putJson('/api/v1/auth/password', [
            'current_password' => 'password',
            'password' => 'new-password-123',
            'password_confirmation' => 'new-password-123',
        ])->assertOk();

        $this->assertSame(1, $user->tokens()->count());
        $this->postJson('/api/v1/auth/login', ['email' => 'ada@p23africa.com', 'password' => 'new-password-123'])->assertOk();
        $this->assertNotEmpty($other);
    }

    public function test_forgot_password_sends_frontend_link_without_leaking_accounts(): void
    {
        Notification::fake();
        $user = $this->makeUser();

        $this->postJson('/api/v1/auth/forgot-password', ['email' => 'unknown@p23africa.com'])->assertOk();
        $this->postJson('/api/v1/auth/forgot-password', ['email' => 'ada@p23africa.com'])->assertOk();

        Notification::assertSentTo($user, ResetPassword::class, function (ResetPassword $notification) use ($user) {
            $url = $notification->toMail($user)->actionUrl;

            return str_starts_with($url, 'http://localhost:3000/reset-password/')
                && str_contains($url, 'email=ada%40p23africa.com');
        });
    }

    public function test_reset_password_flow(): void
    {
        $user = $this->makeUser();
        $user->createToken('old');
        $token = Password::broker()->createToken($user);

        $this->getJson("/api/v1/auth/reset-password/{$token}?email=ada@p23africa.com")
            ->assertOk()->assertJsonPath('data.valid', true);

        $this->getJson('/api/v1/auth/reset-password/bogus?email=ada@p23africa.com')
            ->assertOk()->assertJsonPath('data.valid', false);

        $this->postJson('/api/v1/auth/reset-password', [
            'email' => 'ada@p23africa.com',
            'token' => $token,
            'password' => 'brand-new-pass',
            'password_confirmation' => 'brand-new-pass',
        ])->assertOk()->assertJsonPath('data.redirect_path', '/login');

        $this->assertSame(0, $user->tokens()->count());
        $this->postJson('/api/v1/auth/login', ['email' => 'ada@p23africa.com', 'password' => 'brand-new-pass'])->assertOk();
    }

    public function test_cors_allows_configured_frontend_origin(): void
    {
        $this->call('OPTIONS', '/api/v1/auth/login', server: [
            'HTTP_ORIGIN' => 'http://localhost:3000',
            'HTTP_ACCESS_CONTROL_REQUEST_METHOD' => 'POST',
        ])->assertHeader('Access-Control-Allow-Origin', 'http://localhost:3000');
    }

    public function test_create_admin_command(): void
    {
        $this->artisan('me:create-admin', ['email' => 'Boss@P23africa.com', '--role' => 'supervisor', '--password' => 'secret-pass-1'])
            ->assertSuccessful();

        $user = User::where('email', 'boss@p23africa.com')->firstOrFail();
        $this->assertTrue($user->hasRole('supervisor'));

        $this->artisan('me:create-admin', ['email' => 'x@p23africa.com', '--role' => 'god'])->assertFailed();
    }
}
