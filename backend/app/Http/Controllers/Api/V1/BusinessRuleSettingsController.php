<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Support\Settings\BusinessSettings;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * Settings → Business rules. Everyone signed in can read the rules (so the
 * team knows how figures are worked out); only admins change them.
 */
class BusinessRuleSettingsController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        return $this->success(message: 'Business rules.', data: BusinessSettings::describe($request->user()->hasRole('admin')));
    }

    public function update(Request $request, string $group): JsonResponse
    {
        $request->validate(['values' => ['required', 'array']]);
        $changed = BusinessSettings::save($group, (array) $request->input('values'), $request->user());

        return $this->success(
            message: $changed === 0 ? 'Nothing changed.' : ($changed === 1 ? '1 rule saved.' : "{$changed} rules saved."),
            data: BusinessSettings::describe(true) + ['changed' => $changed],
        );
    }

    public function reset(Request $request, string $group): JsonResponse
    {
        $changed = BusinessSettings::reset($group, $request->user());

        return $this->success(
            message: $changed === 0 ? 'Already on the defaults.' : 'Defaults restored.',
            data: BusinessSettings::describe(true) + ['changed' => $changed],
        );
    }

    public function changes(Request $request): JsonResponse
    {
        return $this->success(message: 'Recent changes.', data: BusinessSettings::changes($request->query('group')));
    }
}
