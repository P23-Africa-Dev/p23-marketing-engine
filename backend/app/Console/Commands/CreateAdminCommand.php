<?php

namespace App\Console\Commands;

use App\Models\User;
use App\Support\Roles;
use Database\Seeders\RoleSeeder;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Str;

class CreateAdminCommand extends Command
{
    protected $signature = 'me:create-admin
        {email : Email address of the user}
        {--name= : Display name (defaults to the part before @)}
        {--role=admin : One of admin, supervisor, staff}
        {--password= : Password (a random one is generated and printed if omitted)}';

    protected $description = 'Create or update a marketing engine user with a role';

    public function handle(): int
    {
        $email = strtolower(trim((string) $this->argument('email')));
        $role = (string) $this->option('role');

        $validator = Validator::make(
            ['email' => $email, 'role' => $role],
            ['email' => ['required', 'email'], 'role' => ['required', 'in:'.implode(',', Roles::ALL)]],
        );

        if ($validator->fails()) {
            foreach ($validator->errors()->all() as $error) {
                $this->error($error);
            }

            return self::FAILURE;
        }

        $this->callSilently('db:seed', ['--class' => RoleSeeder::class, '--force' => true]);

        $generated = ! $this->option('password');
        $password = $this->option('password') ?: Str::password(16, symbols: false);

        $user = User::query()->updateOrCreate(
            ['email' => $email],
            [
                'name' => $this->option('name') ?: Str::of($email)->before('@')->headline()->toString(),
                'password' => $password,
                'status' => User::STATUS_ACTIVE,
                'email_verified_at' => now(),
            ],
        );

        $user->syncRoles([$role]);

        $this->info("User {$user->email} is now {$role}.");

        if ($generated) {
            $this->line("Generated password: {$password}");
            $this->warn('Share it securely and ask the user to change it after first login.');
        }

        return self::SUCCESS;
    }
}
