<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Support\OrgContext;
use App\Support\Workspace;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * Settings › Organisation: the single workspace's name.
 */
class OrganizationController extends Controller
{
    public function update(Request $request): JsonResponse
    {
        $data = $request->validate([
            'name' => ['required', 'string', 'min:2', 'max:120'],
        ]);

        OrgContext::workspace()->forceFill(['name' => trim($data['name'])])->save();

        return response()->json(['data' => Workspace::organizationFor($request->user())]);
    }
}
