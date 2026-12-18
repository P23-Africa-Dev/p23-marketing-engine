<?php

use App\Http\Middleware\EnsureCanManageSocial;
use App\Http\Middleware\EnsureUserIsActive;
use App\Http\Middleware\ResolveOrganization;
use Illuminate\Auth\AuthenticationException;
use Illuminate\Foundation\Application;
use Illuminate\Foundation\Configuration\Exceptions;
use Illuminate\Foundation\Configuration\Middleware;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;
use Spatie\Permission\Exceptions\UnauthorizedException;
use Spatie\Permission\Middleware\PermissionMiddleware;
use Spatie\Permission\Middleware\RoleMiddleware;
use Spatie\Permission\Middleware\RoleOrPermissionMiddleware;

return Application::configure(basePath: dirname(__DIR__))
    ->withRouting(
        web: __DIR__.'/../routes/web.php',
        api: __DIR__.'/../routes/api.php',
        apiPrefix: 'api/v1',
        commands: __DIR__.'/../routes/console.php',
        health: '/up',
    )
    ->withMiddleware(function (Middleware $middleware): void {
        $middleware->alias([
            'role' => RoleMiddleware::class,
            'permission' => PermissionMiddleware::class,
            'role_or_permission' => RoleOrPermissionMiddleware::class,
            'active' => EnsureUserIsActive::class,
            'social.manage' => EnsureCanManageSocial::class,
            'org.resolve' => ResolveOrganization::class,
        ]);

        // Only reachable through Caddy on the private Docker network.
        $middleware->trustProxies(at: '*');

        // Pure token API: never redirect unauthenticated API calls to a login page.
        $middleware->redirectGuestsTo(fn (Request $request) => $request->is('api/*') ? null : '/');
    })
    ->withExceptions(function (Exceptions $exceptions): void {
        $exceptions->shouldRenderJsonWhen(
            fn (Request $request) => $request->is('api/*') || $request->expectsJson(),
        );

        $exceptions->render(function (AuthenticationException $e, Request $request) {
            if ($request->is('api/*')) {
                return response()->json(['message' => 'Unauthenticated.', 'code' => 'unauthenticated'], 401);
            }
        });

        $exceptions->render(function (UnauthorizedException $e, Request $request) {
            if ($request->is('api/*')) {
                return response()->json([
                    'message' => 'You do not have permission to perform this action.',
                    'code' => 'forbidden',
                ], 403);
            }
        });

        // CRM, Customers and mailbox endpoints (ported from Factory23) answer validation
        // errors in their envelope: { success: false, message, data, errors },
        // with every message joined so the dashboard toast shows the reason.
        $exceptions->render(function (ValidationException $e, Request $request) {
            if (! $request->is('api/v1/crm/*', 'api/v1/email-accounts', 'api/v1/email-accounts/*', 'api/v1/customers', 'api/v1/customers/*', 'api/v1/whatsapp/*')) {
                return null;
            }

            $errors = $e->errors();
            $messages = collect($errors)->flatten()->filter()->values();

            return response()->json([
                'success' => false,
                'message' => $messages->isNotEmpty() ? $messages->implode(' ') : 'The given data was invalid.',
                'data' => null,
                'errors' => $errors,
            ], 422);
        });
    })->create();
