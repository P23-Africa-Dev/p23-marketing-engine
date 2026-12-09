<?php

namespace Database\Seeders;

use App\Models\User;
use App\Support\Roles;
use Illuminate\Database\Seeder;

class DatabaseSeeder extends Seeder
{
    /**
     * Seed the application's database.
     *
     * Roles are always seeded. A local demo admin is only created outside
     * production; production admins are created with `php artisan me:create-admin`.
     */
    public function run(): void
    {
        $this->call(RoleSeeder::class);
        $this->call(SignalTypeDefinitionSeeder::class);

        if (app()->isProduction()) {
            return;
        }

        $admin = User::query()->firstOrCreate(
            ['email' => 'admin@marketing.test'],
            ['name' => 'Local Admin', 'password' => 'password', 'email_verified_at' => now()],
        );

        $admin->syncRoles([Roles::ADMIN]);
    }
}
