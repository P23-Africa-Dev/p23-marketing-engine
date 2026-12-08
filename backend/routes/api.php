<?php

use App\Http\Controllers\Api\AuthController;
use App\Http\Controllers\Api\HealthController;
use App\Http\Controllers\Api\Legacy\BrnSubmissionController;
use App\Http\Controllers\Api\Legacy\ContactSubmissionController;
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

        // Content › Contact submissions — admin|supervisor; deleting is admin only.
        Route::middleware('role:admin|supervisor')->prefix('contacts')->name('contacts.')->group(function () {
            Route::get('/', [ContactSubmissionController::class, 'index'])->name('index');
            Route::get('/stats', [ContactSubmissionController::class, 'stats'])->name('stats');
            Route::get('/export', [ContactSubmissionController::class, 'export'])->name('export');
            Route::get('/{contact}', [ContactSubmissionController::class, 'show'])->whereNumber('contact')->name('show');

            Route::middleware('role:admin')->group(function () {
                Route::post('/bulk-delete', [ContactSubmissionController::class, 'bulkDestroy'])->name('bulk-destroy');
                Route::delete('/{contact}', [ContactSubmissionController::class, 'destroy'])->whereNumber('contact')->name('destroy');
            });
        });

        // Applications › BRN — admin|supervisor.
        Route::middleware('role:admin|supervisor')->prefix('brn')->name('brn.')->group(function () {
            Route::get('/', [BrnSubmissionController::class, 'index'])->name('index');
            Route::get('/stats', [BrnSubmissionController::class, 'stats'])->name('stats');
            Route::get('/{brn}', [BrnSubmissionController::class, 'show'])->whereNumber('brn')->name('show');
            Route::post('/{brn}/approve', [BrnSubmissionController::class, 'approve'])->whereNumber('brn')->name('approve');
            Route::post('/{brn}/decline', [BrnSubmissionController::class, 'decline'])->whereNumber('brn')->name('decline');
            Route::delete('/{brn}', [BrnSubmissionController::class, 'destroy'])->whereNumber('brn')->name('destroy');
        });
    });
});
