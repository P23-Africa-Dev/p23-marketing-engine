<?php

use App\Http\Controllers\Api\AuthController;
use App\Http\Controllers\Api\HealthController;
use App\Http\Controllers\Api\Legacy\SyncStatusController;
use App\Http\Controllers\Api\Legacy\WebhookController;
use App\Http\Controllers\Api\PasswordResetController;
use App\Http\Middleware\VerifyLegacyWebhook;
use Illuminate\Support\Facades\Route;

/*
|--------------------------------------------------------------------------
| API routes — all prefixed with /api/v1 (see bootstrap/app.php)
|--------------------------------------------------------------------------
*/

Route::get('/health', HealthController::class)->name('health');

Route::prefix('auth')->name('auth.')->group(function () {
    Route::post('/login', [AuthController::class, 'login'])
        ->middleware('throttle:login')->name('login');

    Route::middleware('throttle:password-reset')->group(function () {
        Route::post('/forgot-password', [PasswordResetController::class, 'sendLink'])->name('password.email');
        Route::get('/reset-password/{token}', [PasswordResetController::class, 'validateToken'])->name('password.validate');
        Route::post('/reset-password', [PasswordResetController::class, 'reset'])->name('password.reset');
    });

    Route::middleware(['auth:sanctum', 'active'])->group(function () {
        Route::post('/logout', [AuthController::class, 'logout'])->name('logout');
        Route::get('/me', [AuthController::class, 'me'])->name('me');
        Route::match(['patch', 'post'], '/me', [AuthController::class, 'updateMe'])->name('me.update');
        Route::put('/password', [AuthController::class, 'changePassword'])->name('password.change');
    });
});

/*
| Legacy P23 Africa website (mirror + bridge)
*/
Route::prefix('legacy')->name('legacy.')->group(function () {
    // Pushed by the old site; authenticated by HMAC signature, not a user token.
    Route::post('/webhooks/ingest', [WebhookController::class, 'ingest'])
        ->middleware(VerifyLegacyWebhook::class)
        ->withoutMiddleware('throttle:api')
        ->name('webhooks.ingest');

    Route::middleware(['auth:sanctum', 'active'])->group(function () {
        Route::get('/sync-status', SyncStatusController::class)->name('sync-status');
    });
});
