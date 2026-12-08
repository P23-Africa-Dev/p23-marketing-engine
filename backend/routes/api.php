<?php

use App\Http\Controllers\Api\AuthController;
use App\Http\Controllers\Api\HealthController;
use App\Http\Controllers\Api\Legacy\AnalyticsController;
use App\Http\Controllers\Api\Legacy\BrnSubmissionController;
use App\Http\Controllers\Api\Legacy\ConsultationController;
use App\Http\Controllers\Api\Legacy\ContactSubmissionController;
use App\Http\Controllers\Api\Legacy\EbookController;
use App\Http\Controllers\Api\Legacy\EventController;
use App\Http\Controllers\Api\Legacy\ResourceHubController;
use App\Http\Controllers\Api\Legacy\SyncStatusController;
use App\Http\Controllers\Api\Legacy\WebhookController;
use App\Http\Controllers\Api\PasswordResetController;
use App\Http\Middleware\EnsureEbookAccess;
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

        // Content › Events — any staff role (same as the old dashboard).
        Route::middleware('role:admin|supervisor|staff')->prefix('events')->name('events.')->group(function () {
            Route::get('/', [EventController::class, 'index'])->name('index');
            Route::get('/stats', [EventController::class, 'stats'])->name('stats');
            Route::get('/booking-fields', [EventController::class, 'bookingFields'])->name('booking-fields');
            Route::post('/', [EventController::class, 'store'])->name('store');
            Route::prefix('/{event}')->whereNumber('event')->group(function () {
                Route::get('/', [EventController::class, 'show'])->name('show');
                Route::post('/', [EventController::class, 'update'])->name('update'); // POST: multipart uploads
                Route::delete('/', [EventController::class, 'destroy'])->name('destroy');
                Route::get('/bookings', [EventController::class, 'bookings'])->name('bookings');
                Route::get('/bookings/export', [EventController::class, 'exportBookings'])->name('bookings.export');
                Route::get('/feedback', [EventController::class, 'feedback'])->name('feedback');
                Route::get('/clicks', [EventController::class, 'clicks'])->name('clicks');
                Route::get('/history', [EventController::class, 'updateHistory'])->name('history');
                Route::post('/send-reminder', [EventController::class, 'sendReminder'])->name('send-reminder');
                Route::post('/send-feedback', [EventController::class, 'sendFeedback'])->name('send-feedback');
            });
        });

        // Content › Resource Hub — any staff role.
        Route::middleware('role:admin|supervisor|staff')->prefix('resource-hub')->name('resource-hub.')->group(function () {
            Route::get('/blogs', [ResourceHubController::class, 'blogs'])->name('blogs.index');
            Route::post('/blogs', [ResourceHubController::class, 'storeBlog'])->name('blogs.store');
            Route::get('/blogs/{blog}', [ResourceHubController::class, 'showBlog'])->whereNumber('blog')->name('blogs.show');
            Route::post('/blogs/{blog}', [ResourceHubController::class, 'updateBlog'])->whereNumber('blog')->name('blogs.update');
            Route::delete('/blogs/{blog}', [ResourceHubController::class, 'destroyBlog'])->whereNumber('blog')->name('blogs.destroy');
            Route::get('/categories', [ResourceHubController::class, 'categories'])->name('categories.index');
            Route::post('/categories', [ResourceHubController::class, 'storeCategory'])->name('categories.store');
            Route::post('/categories/{category}', [ResourceHubController::class, 'updateCategory'])->whereNumber('category')->name('categories.update');
            Route::delete('/categories/{category}', [ResourceHubController::class, 'destroyCategory'])->whereNumber('category')->name('categories.destroy');
        });

        // Content › Ebook downloads — any staff role; the paid Ultimate
        // Funding list is admin|supervisor, as on the old dashboard.
        Route::prefix('ebooks')->name('ebooks.')->group(function () {
            $types = 'playbook|sales-book|ultimate-funding';
            Route::middleware('role:admin|supervisor|staff')->group(function () {
                Route::get('/stats', [EbookController::class, 'stats'])->name('stats');
                Route::post('/sales-book/resend-pending', [EbookController::class, 'resendPending'])->name('sales-book.resend');
                Route::post('/sales-book/{id}/phone', [EbookController::class, 'updatePhone'])->whereNumber('id')->name('sales-book.phone');
            });
            Route::middleware(EnsureEbookAccess::class)->group(function () use ($types) {
                Route::get('/{type}', [EbookController::class, 'index'])->where('type', $types)->name('index');
                Route::get('/{type}/export', [EbookController::class, 'export'])->where('type', $types)->name('export');
                Route::delete('/{type}/{id}', [EbookController::class, 'destroy'])->where('type', $types)->whereNumber('id')->name('destroy');
            });
        });

        // Applications › Consultations — admin|supervisor.
        Route::middleware('role:admin|supervisor')->prefix('consultations')->name('consultations.')->group(function () {
            Route::get('/', [ConsultationController::class, 'index'])->name('index');
            Route::get('/stats', [ConsultationController::class, 'stats'])->name('stats');
            Route::post('/bulk-delete', [ConsultationController::class, 'bulkDestroy'])->name('bulk-destroy');
            Route::prefix('/{consultation}')->whereNumber('consultation')->group(function () {
                Route::get('/', [ConsultationController::class, 'show'])->name('show');
                Route::delete('/', [ConsultationController::class, 'destroy'])->name('destroy');
                Route::post('/reply', [ConsultationController::class, 'reply'])->name('reply');
                Route::post('/messages/{message}/read', [ConsultationController::class, 'markMessageRead'])->whereNumber('message')->name('messages.read');
                Route::post('/payment-instructions', [ConsultationController::class, 'paymentInstructions'])->name('payment-instructions');
                Route::post('/mark-paid', [ConsultationController::class, 'markPaid'])->name('mark-paid');
                Route::post('/schedule', [ConsultationController::class, 'schedule'])->name('schedule');
            });
        });

        // Applications › Click reports — any staff role; Expansion guide — admin.
        Route::middleware('role:admin|supervisor|staff')->prefix('clicks')->name('clicks.')->group(function () {
            Route::get('/', [AnalyticsController::class, 'clicks'])->name('index');
            Route::get('/export', [AnalyticsController::class, 'exportClicks'])->name('export');
            Route::post('/backfill-countries', [AnalyticsController::class, 'backfillCountries'])->name('backfill-countries');
        });
        Route::middleware('role:admin')->prefix('expansion-guide')->name('expansion.')->group(function () {
            Route::get('/', [AnalyticsController::class, 'expansion'])->name('index');
            Route::get('/export', [AnalyticsController::class, 'exportExpansion'])->name('export');
        });
    });
});
