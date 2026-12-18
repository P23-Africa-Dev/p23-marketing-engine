<?php

namespace App\Http\Middleware;

use App\Support\Social\SocialSetupAccess;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/** Admins, or the team members an admin assigned the social setup to. */
class EnsureCanManageSocial
{
    public function handle(Request $request, Closure $next): Response
    {
        if (! SocialSetupAccess::canManage($request->user())) {
            return response()->json([
                'success' => false,
                'message' => 'Only admins, or the team member an admin asked to set up social media, can do this.',
                'errors' => null,
                'data' => null,
            ], 403);
        }

        return $next($request);
    }
}
