<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\AppNotification;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * The signed-in user's own in-app notifications (the bell).
 */
class NotificationController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'is_read' => ['nullable', 'in:0,1'],
            'per_page' => ['nullable', 'integer', 'min:1', 'max:50'],
            'page' => ['nullable', 'integer', 'min:1'],
        ]);

        $query = AppNotification::query()->where('user_id', $request->user()->id)->latest('id');
        if (isset($validated['is_read'])) {
            $validated['is_read'] === '1' ? $query->whereNotNull('read_at') : $query->whereNull('read_at');
        }

        $page = $query->paginate((int) ($validated['per_page'] ?? 20));

        return response()->json(['data' => [
            'items' => collect($page->items())->map(fn (AppNotification $n) => $n->toApi())->all(),
            'pagination' => [
                'current_page' => $page->currentPage(),
                'per_page' => $page->perPage(),
                'total' => $page->total(),
                'next_page_url' => $page->nextPageUrl(),
                'prev_page_url' => $page->previousPageUrl(),
            ],
        ]]);
    }

    public function unreadCount(Request $request): JsonResponse
    {
        $count = AppNotification::query()->where('user_id', $request->user()->id)->whereNull('read_at')->count();

        return response()->json(['data' => ['unread_count' => $count]]);
    }

    public function markRead(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'notification_ids' => ['required', 'array', 'max:200'],
            'notification_ids.*' => ['integer'],
        ]);

        $updated = AppNotification::query()
            ->where('user_id', $request->user()->id)
            ->whereIn('id', $validated['notification_ids'])
            ->whereNull('read_at')
            ->update(['read_at' => now()]);

        return response()->json(['data' => ['updated' => $updated]]);
    }

    public function markAllRead(Request $request): JsonResponse
    {
        $updated = AppNotification::query()
            ->where('user_id', $request->user()->id)
            ->whereNull('read_at')
            ->update(['read_at' => now()]);

        return response()->json(['data' => ['updated' => $updated]]);
    }

    public function destroy(Request $request, int $id): JsonResponse
    {
        $deleted = AppNotification::query()->where('user_id', $request->user()->id)->where('id', $id)->delete();
        abort_if($deleted === 0, 404, 'Notification not found.');

        return response()->json(['message' => 'Notification deleted.']);
    }
}
