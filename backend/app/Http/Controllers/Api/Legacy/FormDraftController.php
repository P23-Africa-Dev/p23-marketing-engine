<?php

namespace App\Http\Controllers\Api\Legacy;

use App\Http\Controllers\Controller;
use App\Models\Customers\LegacyLink;
use App\Models\Legacy\LegacyContactDraft;
use App\Models\Legacy\LegacyModel;
use App\Models\Legacy\LegacyQuizDraft;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\StreamedResponse;

/**
 * Readiness assessments › Incomplete and Contact submissions › Incomplete:
 * website forms started but not finished, mirrored step by step. Read-only;
 * abandoned ones with an email also become CRM leads ("Website · Unfinished form").
 */
class FormDraftController extends Controller
{
    private const FORMS = [
        'assessments' => ['model' => LegacyQuizDraft::class, 'resource' => 'quiz_drafts', 'name' => 'full_name', 'steps' => LegacyQuizDraft::TOTAL_STEPS],
        'contacts' => ['model' => LegacyContactDraft::class, 'resource' => 'contact_drafts', 'name' => 'name', 'steps' => LegacyContactDraft::TOTAL_STEPS],
    ];

    public function index(Request $request, string $form): JsonResponse
    {
        $this->validateFilters($request);
        $page = $this->filtered($request, $form)->paginate(min(100, max(1, (int) $request->integer('per_page', 20))))->withQueryString();
        $leads = $this->leads($form, $page->getCollection()->pluck('legacy_id')->all());

        return response()->json([
            'data' => $page->getCollection()->map(fn (LegacyModel $d) => $this->row($form, $d, $leads)),
            'meta' => ['current_page' => $page->currentPage(), 'last_page' => $page->lastPage(), 'per_page' => $page->perPage(), 'total' => $page->total()],
        ]);
    }

    public function stats(string $form): JsonResponse
    {
        $cfg = self::FORMS[$form];
        $open = fn () => $cfg['model']::query()->where('status', 'in_progress');

        return response()->json(['data' => [
            'in_progress' => $open()->count(),
            'with_email' => $open()->whereNotNull('email')->where('email', '!=', '')->count(),
            'this_week' => $open()->where('legacy_created_at', '>=', now()->startOfWeek())->count(),
            'became_leads' => LegacyLink::query()->where('legacy_resource', $cfg['resource'])->whereNotNull('crm_lead_id')->count(),
            'abandon_hours' => (int) config('customers.intake.draft_abandon_hours', 24),
        ]]);
    }

    public function show(string $form, int $draft): JsonResponse
    {
        $row = self::FORMS[$form]['model']::query()->where('legacy_id', $draft)->firstOrFail();

        return response()->json(['data' => $this->row($form, $row, $this->leads($form, [$draft]), detail: true)]);
    }

    public function export(Request $request, string $form): StreamedResponse
    {
        $this->validateFilters($request);
        $query = $this->filtered($request, $form);

        return response()->streamDownload(function () use ($query, $form) {
            $out = fopen('php://output', 'w');
            fwrite($out, "\xEF\xBB\xBF");
            fputcsv($out, ['ID', 'Name', 'Email', 'Phone', 'Company', 'Status', 'Reached Step', 'Of', 'Filled In', 'Last Activity', 'Started At', 'CRM Lead']);
            $query->chunk(500, function ($rows) use ($out, $form) {
                $leads = $this->leads($form, $rows->pluck('legacy_id')->all());
                foreach ($rows as $d) {
                    $r = $this->row($form, $d, $leads, detail: true);
                    fputcsv($out, [$r['id'], $r['name'], $r['email'], $r['phone'], $r['company'], $r['status'], $r['reachedStep'], $r['totalSteps'],
                        collect($r['fields'])->map(fn ($f) => $f['label'].': '.$f['value'])->implode(' | '),
                        $r['lastActivityAt'], $r['startedAt'], $r['lead']['id'] ?? '']);
                }
            });
            fclose($out);
        }, 'incomplete-'.$form.'-'.now()->format('Y-m-d-His').'.csv', ['Content-Type' => 'text/csv; charset=UTF-8']);
    }

    private function validateFilters(Request $request): void
    {
        $request->validate([
            'status' => ['nullable', 'in:in_progress,submitted,all'],
            'search' => ['nullable', 'string', 'max:200'],
            'per_page' => ['nullable', 'integer', 'min:1', 'max:100'],
        ]);
    }

    private function filtered(Request $request, string $form): Builder
    {
        $cfg = self::FORMS[$form];
        $status = $request->input('status', 'in_progress');

        return $cfg['model']::query()
            ->when($status !== 'all', fn (Builder $q) => $q->where('status', $status))
            ->when($request->filled('search'), function (Builder $q) use ($request, $cfg) {
                $term = '%'.addcslashes($request->string('search')->trim()->toString(), '%_\\').'%';
                $q->where(fn (Builder $w) => $w->where($cfg['name'], 'like', $term)->orWhere('email', 'like', $term)->orWhere('company_name', 'like', $term));
            })
            ->orderByRaw('COALESCE(last_activity_at, legacy_updated_at) DESC')
            ->orderByDesc('legacy_id');
    }

    /** @return array<int, array{id: int, name: ?string}> */
    private function leads(string $form, array $legacyIds): array
    {
        return LegacyLink::query()->with('lead:id,name')
            ->where('legacy_resource', self::FORMS[$form]['resource'])->whereIn('legacy_id', $legacyIds)->whereNotNull('crm_lead_id')->get()
            ->mapWithKeys(fn (LegacyLink $l) => [(int) $l->legacy_id => ['id' => (int) $l->crm_lead_id, 'name' => $l->lead?->name]])->all();
    }

    /** @return array<string, mixed> */
    private function row(string $form, LegacyModel $d, array $leads, bool $detail = false): array
    {
        $cfg = self::FORMS[$form];
        $row = [
            'id' => (int) $d->legacy_id,
            'name' => $d->{$cfg['name']},
            'email' => $d->email,
            'phone' => $form === 'contacts' ? trim(($d->country_code ? $d->country_code.' ' : '').$d->phone) ?: null : $d->phone,
            'company' => $d->company_name,
            'status' => $d->status,
            'reachedStep' => (int) $d->reached_step,
            'totalSteps' => $cfg['steps'],
            'lastActivityAt' => ($d->last_activity_at ?? $d->legacy_updated_at)?->toIso8601String(),
            'startedAt' => $d->legacy_created_at?->toIso8601String(),
            'followedUpAt' => $d->followed_up_at?->toIso8601String(),
            'lead' => $leads[(int) $d->legacy_id] ?? null,
        ];
        if ($form === 'assessments') {
            $row['questionsAnswered'] = $d->answeredQuestions();
        }
        if ($detail) {
            $row['fields'] = $this->fields($form, $d);
        }

        return $row;
    }

    /** @return list<array{label: string, value: string}> */
    private function fields(string $form, LegacyModel $d): array
    {
        $labels = $form === 'contacts' ? LegacyContactDraft::FIELD_LABELS : [
            'website' => 'Website', 'role' => 'Role', 'industry' => 'Industry', 'target_markets' => 'Target markets', 'expansion_plans' => 'Expansion plans',
        ];
        $values = $form === 'contacts' ? (array) $d->answers : $d->profile();
        $out = [];
        foreach ($labels as $key => $label) {
            $v = $values[$key] ?? null;
            $v = is_array($v) ? implode(', ', array_filter(array_map('strval', $v))) : trim((string) $v);
            if ($v !== '') {
                $out[] = ['label' => $label, 'value' => $v];
            }
        }

        return $out;
    }
}
