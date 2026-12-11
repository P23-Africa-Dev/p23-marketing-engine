<?php

namespace App\Http\Controllers\Api\Legacy;

use App\Http\Controllers\Controller;
use App\Legacy\LegacyActionRunner;
use App\Models\Legacy\LegacyModel;
use App\Models\Legacy\LegacyPlaybookDownload;
use App\Models\Legacy\LegacySalesBookDownload;
use App\Models\Legacy\LegacyUltimateFundingDownload;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Symfony\Component\HttpFoundation\StreamedResponse;

/**
 * Content › Ebook downloads — Founders playbook, Funding readiness guide
 * ("sales book") and the paid Ultimate funding playbook.
 */
class EbookController extends Controller
{
    /** URL segment => [mirror model, bridge resource, label] */
    public const TYPES = [
        'playbook' => [LegacyPlaybookDownload::class, 'playbook_downloads', 'Founders Playbook'],
        'sales-book' => [LegacySalesBookDownload::class, 'sales_book_downloads', 'Funding Readiness Guide'],
        'ultimate-funding' => [LegacyUltimateFundingDownload::class, 'ultimate_funding_downloads', 'Ultimate Funding Playbook'],
    ];

    public function stats(): JsonResponse
    {
        $playbook = LegacyPlaybookDownload::query()->count();
        $salesBook = LegacySalesBookDownload::query()->count();
        $ultimate = LegacyUltimateFundingDownload::query()->count();
        $paid = LegacyUltimateFundingDownload::query()->where('payment_completed', true);

        return response()->json(['data' => [
            'playbook_downloads' => $playbook,
            'sales_book_downloads' => $salesBook,
            'sales_book_pending_emails' => LegacySalesBookDownload::query()->whereNull('email_sent_at')->count(),
            'ultimate_funding_downloads' => $ultimate,
            'ultimate_funding_paid' => (clone $paid)->count(),
            'total_revenue' => round((float) (clone $paid)->sum('amount_paid'), 2),
            'total_downloads' => $playbook + $salesBook + $ultimate,
        ]]);
    }

    public function index(Request $request, string $type): JsonResponse
    {
        $this->validateFilters($request);
        $page = $this->query($request, $type)
            ->paginate(min(100, max(1, (int) $request->integer('per_page', 20))))
            ->withQueryString();

        return response()->json([
            'data' => collect($page->items())->map(fn (LegacyModel $m) => $this->toArray($type, $m))->all(),
            'meta' => ['current_page' => $page->currentPage(), 'last_page' => $page->lastPage(), 'per_page' => $page->perPage(), 'total' => $page->total()],
        ]);
    }

    public function export(Request $request, string $type): StreamedResponse
    {
        $this->validateFilters($request);
        $query = $this->query($request, $type);

        return response()->streamDownload(function () use ($query, $type) {
            $out = fopen('php://output', 'w');
            fwrite($out, "\xEF\xBB\xBF");
            $header = null;
            $query->chunk(500, function ($rows) use ($out, $type, &$header) {
                foreach ($rows as $row) {
                    $line = $this->toArray($type, $row);
                    if ($header === null) {
                        $header = array_keys($line);
                        fputcsv($out, $header);
                    }
                    fputcsv($out, array_map(fn ($v) => is_bool($v) ? ($v ? 'Yes' : 'No') : (is_array($v) ? json_encode($v) : $v), $line));
                }
            });
            if ($header === null) {
                fputcsv($out, ['No records']);
            }
            fclose($out);
        }, $type.'-downloads-'.now()->format('Y-m-d').'.csv', ['Content-Type' => 'text/csv; charset=UTF-8']);
    }

    public function destroy(Request $request, string $type, int $id, LegacyActionRunner $runner): JsonResponse
    {
        [$model, $resource] = self::TYPES[$type];
        $model::query()->where('legacy_id', $id)->firstOrFail();

        $runner->run($request->user(), $resource, 'DELETE', "ebooks/{$type}/{$id}");

        return response()->json(['message' => 'Download record deleted.']);
    }

    public function updatePhone(Request $request, int $id, LegacyActionRunner $runner): JsonResponse
    {
        $phone = $request->validate(['phone' => ['required', 'string', 'max:50']])['phone'];
        LegacySalesBookDownload::query()->where('legacy_id', $id)->firstOrFail();

        $runner->run($request->user(), 'sales_book_downloads', 'POST', "ebooks/sales-book/{$id}/phone", ['phone' => $phone]);

        return response()->json([
            'message' => 'Phone number updated.',
            'data' => $this->toArray('sales-book', LegacySalesBookDownload::query()->where('legacy_id', $id)->firstOrFail()),
        ]);
    }

    public function resendPending(Request $request, LegacyActionRunner $runner): JsonResponse
    {
        $response = $runner->run($request->user(), 'sales_book_downloads', 'POST', 'ebooks/sales-book/resend-pending');
        $sent = (int) ($response['sent_count'] ?? 0);
        $failed = (int) ($response['failed_count'] ?? 0);

        return response()->json([
            'message' => $sent === 0 && $failed === 0
                ? 'No pending emails found to resend.'
                : "Resent {$sent} email(s)".($failed ? ", {$failed} failed." : '.'),
            'data' => ['sent_count' => $sent, 'failed_count' => $failed, 'failed_emails' => $response['failed_emails'] ?? []],
        ]);
    }

    private function validateFilters(Request $request): void
    {
        $request->validate([
            'search' => ['nullable', 'string', 'max:200'],
            'status' => ['nullable', 'in:paid,unpaid,email_pending,email_sent'],
            'per_page' => ['nullable', 'integer', 'min:1', 'max:100'],
        ]);
    }

    /**
     * @return Builder<LegacyModel>
     */
    private function query(Request $request, string $type): Builder
    {
        /** @var class-string<LegacyModel> $model */
        [$model] = self::TYPES[$type];

        return $model::query()
            ->when($request->filled('search'), function (Builder $q) use ($request, $type) {
                $term = '%'.addcslashes($request->string('search')->trim()->toString(), '%_\\').'%';
                $q->where(function (Builder $w) use ($term, $type) {
                    $w->where('name', 'like', $term)->orWhere('email', 'like', $term)->orWhere('company', 'like', $term);
                    if ($type === 'sales-book') {
                        $w->orWhere('phone', 'like', $term);
                    }
                    if ($type === 'ultimate-funding') {
                        $w->orWhere('country', 'like', $term)->orWhere('payment_reference', 'like', $term);
                    }
                });
            })
            ->when($request->filled('status'), function (Builder $q) use ($request, $type) {
                match ($request->string('status')->toString()) {
                    'paid' => $type === 'ultimate-funding' ? $q->where('payment_completed', true) : null,
                    'unpaid' => $type === 'ultimate-funding' ? $q->where(fn (Builder $w) => $w->where('payment_completed', false)->orWhereNull('payment_completed')) : null,
                    'email_pending' => $q->whereNull('email_sent_at'),
                    'email_sent' => $q->whereNotNull('email_sent_at'),
                    default => null,
                };
            })
            ->orderByDesc('legacy_created_at')->orderByDesc('legacy_id');
    }

    /**
     * @return array<string, mixed>
     */
    private function toArray(string $type, LegacyModel $m): array
    {
        $base = [
            'id' => $m->legacy_id,
            'name' => $m->name,
            'email' => $m->email,
            'company' => $m->company,
        ];

        $extra = match ($type) {
            'sales-book' => ['phone' => $m->phone],
            'ultimate-funding' => [
                'country' => $m->country,
                'payment_completed' => (bool) $m->payment_completed,
                'payment_status' => $m->payment_status,
                'payment_reference' => $m->payment_reference,
                'amount_paid' => $m->amount_paid !== null ? (float) $m->amount_paid : null,
                'payment_date' => $m->payment_date ? Carbon::parse($m->payment_date)->toIso8601String() : null,
            ],
            default => [],
        };

        return $base + $extra + [
            'email_sent_at' => $m->email_sent_at ? Carbon::parse($m->email_sent_at)->toIso8601String() : null,
            'created_at' => $m->legacy_created_at?->toIso8601String(),
        ];
    }
}
