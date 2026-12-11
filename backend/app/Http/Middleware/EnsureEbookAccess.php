<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Ebook lists: any staff role, except the paid Ultimate Funding list which the
 * old dashboard restricts to admin|supervisor.
 */
class EnsureEbookAccess
{
    public function handle(Request $request, Closure $next): Response
    {
        $roles = $request->route('type') === 'ultimate-funding' ? ['admin', 'supervisor'] : ['admin', 'supervisor', 'staff'];

        if (! $request->user()?->hasAnyRole($roles)) {
            return response()->json(['message' => 'You do not have permission to perform this action.', 'code' => 'forbidden'], 403);
        }

        return $next($request);
    }
}
