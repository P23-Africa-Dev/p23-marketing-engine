<?php

namespace App\Providers;

use App\Legacy\BridgeClient;
use App\Legacy\Sync\LegacyUpserter;
use App\Models\User;
use Illuminate\Auth\Notifications\ResetPassword;
use Illuminate\Cache\RateLimiting\Limit;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\ServiceProvider;

class AppServiceProvider extends ServiceProvider
{
    /**
     * Register any application services.
     */
    public function register(): void
    {
        $this->app->bind(BridgeClient::class, fn () => BridgeClient::fromConfig());
        $this->app->singleton(LegacyUpserter::class);
    }

    /**
     * Bootstrap any application services.
     */
    public function boot(): void
    {
        // Reset links point at the Next.js page: /reset-password/{token}?email=...
        ResetPassword::createUrlUsing(function (User $user, string $token): string {
            return config('marketing.frontend_url').'/reset-password/'.$token
                .'?email='.urlencode($user->getEmailForPasswordReset());
        });

        RateLimiter::for('login', function (Request $request) {
            $email = strtolower((string) $request->input('email'));

            return [
                Limit::perMinute(5)->by('login:'.$email.'|'.$request->ip()),
                Limit::perMinute(30)->by('login-ip:'.$request->ip()),
            ];
        });

        RateLimiter::for('password-reset', fn (Request $request) => Limit::perMinute(6)->by($request->ip()));

        RateLimiter::for('api', fn (Request $request) => Limit::perMinute(120)->by($request->user()?->id ?: $request->ip()));
    }
}
