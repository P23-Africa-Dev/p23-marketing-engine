<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Models\WhatsApp\WhatsAppConversation;
use App\Models\WhatsApp\WhatsAppMessage;
use App\Models\WhatsApp\WhatsAppSetting;
use App\Models\WhatsApp\WhatsAppTemplate;
use App\Services\Crm\CrmLeadService;
use App\Services\WhatsApp\ConversationResolver;
use App\Services\WhatsApp\WhatsAppAccess;
use App\Services\WhatsApp\WhatsAppClient;
use App\Services\WhatsApp\WhatsAppLeadGreeter;
use App\Services\WhatsApp\WhatsAppMessenger;
use App\Services\WhatsApp\WhatsAppNumber;
use App\Services\WhatsApp\WhatsAppPresenter;
use App\Services\WhatsApp\WhatsAppSendRefused;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\Rule;
use Symfony\Component\HttpFoundation\Response;

/**
 * The WhatsApp inbox and the WhatsApp tab of a CRM lead.
 */
class WhatsAppConversationController extends Controller
{
    private const PAGE = 40;

    public function __construct(
        private readonly WhatsAppAccess $access,
        private readonly WhatsAppMessenger $messenger,
        private readonly WhatsAppClient $client,
    ) {}

    public function index(Request $request): JsonResponse
    {
        $data = $request->validate([
            'filter' => ['sometimes', Rule::in(['all', 'mine', 'unread'])],
            'q' => ['sometimes', 'nullable', 'string', 'max:100'],
            'page' => ['sometimes', 'integer', 'min:1'],
        ]);
        $user = $request->user();
        $query = $this->access->conversations($user)->with(['lead.assignee', 'assignee'])
            ->whereNotNull('last_message_at');

        match ($data['filter'] ?? 'all') {
            'mine' => $query->where(fn (Builder $q) => $q->where('assigned_user_id', $user->id)
                ->orWhereHas('lead', fn (Builder $l) => $l->where('assigned_to_user_id', $user->id))),
            'unread' => $query->where('unread_count', '>', 0),
            default => null,
        };
        if (filled($data['q'] ?? null)) {
            $term = trim((string) $data['q']);
            $digits = preg_replace('/\D+/', '', $term) ?? '';
            $query->where(function (Builder $q) use ($term, $digits) {
                $q->where('profile_name', 'like', '%'.$term.'%')
                    ->orWhereHas('lead', fn (Builder $l) => $l->where('name', 'like', '%'.$term.'%')->orWhere('company_name', 'like', '%'.$term.'%'));
                if (strlen($digits) >= 4) {
                    $q->orWhere('wa_id', 'like', '%'.$digits.'%');
                }
            });
        }

        $page = $query->orderByDesc('last_message_at')->paginate(self::PAGE);

        return $this->success('Conversations', [
            'items' => collect($page->items())->map(fn ($c) => WhatsAppPresenter::conversation($c))->values(),
            'pagination' => ['page' => $page->currentPage(), 'has_more' => $page->hasMorePages(), 'total' => $page->total()],
            'unread' => $this->access->conversations($user)->where('unread_count', '>', 0)->count(),
        ]);
    }

    public function show(Request $request, int $id): JsonResponse
    {
        $conversation = $this->access->findConversation($request->user(), $id);

        return $this->success('Conversation', $this->thread($conversation, $request));
    }

    public function messages(Request $request, int $id): JsonResponse
    {
        $conversation = $this->access->findConversation($request->user(), $id);

        return $this->success('Messages', $this->thread($conversation, $request));
    }

    public function send(Request $request, int $id): JsonResponse
    {
        $conversation = $this->access->findConversation($request->user(), $id);

        return $this->dispatchSend($request, $conversation);
    }

    public function markRead(Request $request, int $id): JsonResponse
    {
        $conversation = $this->access->findConversation($request->user(), $id);
        $this->messenger->markRead($conversation);

        return $this->success('Marked as read.', WhatsAppPresenter::conversation($conversation->fresh(['lead', 'assignee'])));
    }

    public function update(Request $request, int $id): JsonResponse
    {
        $user = $request->user();
        $conversation = $this->access->findConversation($user, $id);
        $data = $request->validate([
            'status' => ['sometimes', Rule::in(['open', 'closed'])],
            'assigned_user_id' => ['sometimes', 'nullable', 'integer', Rule::exists('users', 'id')],
        ]);
        if (array_key_exists('assigned_user_id', $data)) {
            abort_unless($this->access->canManage($user), 403, 'Only admins and supervisors can reassign chats.');
        }
        $conversation->fill($data)->save();

        return $this->success('Conversation updated.', WhatsAppPresenter::conversation($conversation->fresh(['lead', 'assignee'])));
    }

    /** Turn an unknown number into a CRM lead. */
    public function createLead(Request $request, int $id, CrmLeadService $crm): JsonResponse
    {
        $user = $request->user();
        $conversation = $this->access->findConversation($user, $id);
        if ($conversation->crm_lead_id) {
            return $this->success('Already linked.', WhatsAppPresenter::conversation($conversation));
        }
        $data = $request->validate([
            'name' => ['sometimes', 'nullable', 'string', 'max:255'],
            'company_name' => ['sometimes', 'nullable', 'string', 'max:255'],
            'email' => ['sometimes', 'nullable', 'email', 'max:255'],
        ]);

        $lead = $crm->findDuplicate($data['email'] ?? null, $conversation->phone_e164)
            ?? $crm->create([
                'name' => filled($data['name'] ?? null) ? $data['name'] : ($conversation->profile_name ?: $conversation->phone_e164),
                'company_name' => $data['company_name'] ?? null,
                'email' => $data['email'] ?? null,
                'phone' => $conversation->phone_e164,
                'source' => 'whatsapp',
                'capture_method' => 'whatsapp',
                'channel' => 'whatsapp',
            ], $user);

        $conversation->forceFill([
            'crm_lead_id' => $lead->id,
            'assigned_user_id' => $conversation->assigned_user_id ?? $lead->assigned_to_user_id,
        ])->save();
        WhatsAppMessage::query()->where('conversation_id', $conversation->id)->whereNull('crm_lead_id')->update(['crm_lead_id' => $lead->id]);

        return $this->success('Lead created.', WhatsAppPresenter::conversation($conversation->fresh(['lead', 'assignee'])));
    }

    // -----------------------------------------------------------------
    // Lead tab
    // -----------------------------------------------------------------

    public function forLead(Request $request, int $id, CrmLeadService $crm, ConversationResolver $resolver, WhatsAppNumber $numbers, WhatsAppLeadGreeter $greeter): JsonResponse
    {
        $lead = $crm->findVisible($request->user(), $id);
        $conversation = $resolver->forLead($lead, create: false);

        $fields = [];
        foreach (WhatsAppSetting::VARIABLE_FIELDS as $field) {
            $fields[$field] = $greeter->field($lead, $field);
        }

        return $this->success('Lead WhatsApp', [
            'configured' => $this->client->isConfigured(),
            'phone' => $lead->phone,
            'phone_valid' => $numbers->waId($lead->phone, $lead->location) !== null,
            'lead_fields' => $fields,
            'thread' => $conversation ? $this->thread($conversation->load(['lead', 'assignee']), $request) : null,
        ]);
    }

    public function startForLead(Request $request, int $id, CrmLeadService $crm, ConversationResolver $resolver): JsonResponse
    {
        $lead = $crm->findVisible($request->user(), $id);
        $conversation = $resolver->forLead($lead);
        if (! $conversation) {
            return $this->error('This lead has no valid phone number. Add one in international format (e.g. +234 801 234 5678).', null, 422);
        }
        if (! $conversation->opted_in_at) {
            $conversation->forceFill(['opted_in_at' => now(), 'opt_in_source' => 'manual'])->save();
        }

        return $this->dispatchSend($request, $conversation->load(['lead', 'assignee']));
    }

    /** Signed link (from the message payload) to a stored attachment. */
    public function media(int $message): Response
    {
        $row = WhatsAppMessage::query()->findOrFail($message);
        $media = (array) ($row->media ?? []);
        abort_if(empty($media['path']), 404);
        $disk = Storage::disk((string) ($media['disk'] ?? config('whatsapp.media_disk', 'local')));
        abort_unless($disk->exists($media['path']), 404);

        $inline = str_starts_with((string) ($media['mime'] ?? ''), 'image/') || str_starts_with((string) ($media['mime'] ?? ''), 'audio/');
        $filename = (string) ($media['filename'] ?? basename((string) $media['path']));

        return $inline
            ? $disk->response($media['path'], $filename, ['Content-Type' => $media['mime'] ?? 'application/octet-stream', 'Cache-Control' => 'private, max-age=3600'])
            : $disk->download($media['path'], $filename, ['Content-Type' => $media['mime'] ?? 'application/octet-stream']);
    }

    // -----------------------------------------------------------------

    private function dispatchSend(Request $request, WhatsAppConversation $conversation): JsonResponse
    {
        $orgId = $conversation->organization_id;
        $data = $request->validate([
            'type' => ['required', Rule::in(['text', 'template', 'media'])],
            'body' => ['required_if:type,text', 'nullable', 'string', 'max:'.WhatsAppMessenger::MAX_TEXT],
            'reply_to_message_id' => ['sometimes', 'nullable', 'integer'],
            'template_id' => ['required_if:type,template', 'nullable', 'integer', Rule::exists('whatsapp_templates', 'id')->where('organization_id', $orgId)],
            'variables' => ['sometimes', 'array', 'max:20'],
            'variables.*' => ['nullable', 'string', 'max:500'],
            'file' => ['required_if:type,media', 'nullable', 'file', 'max:16384'],
            'caption' => ['sometimes', 'nullable', 'string', 'max:1024'],
        ]);
        /** @var User $user */
        $user = $request->user();

        try {
            $message = match ($data['type']) {
                'text' => $this->messenger->sendText(
                    $conversation,
                    (string) $data['body'],
                    $user,
                    isset($data['reply_to_message_id'])
                        ? WhatsAppMessage::query()->where('conversation_id', $conversation->id)->whereKey($data['reply_to_message_id'])->value('wamid')
                        : null,
                ),
                'template' => $this->messenger->sendTemplate(
                    $conversation,
                    WhatsAppTemplate::query()->findOrFail($data['template_id']),
                    array_map(fn ($v) => (string) $v, (array) ($data['variables'] ?? [])),
                    WhatsAppMessage::TRIGGER_MANUAL,
                    $user,
                ),
                'media' => $this->messenger->sendMedia($conversation, $request->file('file'), $data['caption'] ?? null, $user),
            };
        } catch (WhatsAppSendRefused $e) {
            return response()->json(['success' => false, 'message' => $e->getMessage(), 'data' => null, 'errors' => null, 'code' => $e->reason], 422);
        }

        if (! $conversation->assigned_user_id && ! $conversation->lead?->assigned_to_user_id) {
            $conversation->forceFill(['assigned_user_id' => $user->id])->save();
        }

        return $this->success('Message queued.', [
            'message' => WhatsAppPresenter::message($message->fresh('sender')),
            'conversation' => WhatsAppPresenter::conversation($conversation->fresh(['lead', 'assignee'])),
        ], 201);
    }

    /**
     * @return array<string, mixed>
     */
    private function thread(WhatsAppConversation $conversation, Request $request): array
    {
        $before = $request->integer('before') ?: null;
        $messages = $conversation->messages()->with('sender:id,name')
            ->when($before, fn ($q) => $q->where('id', '<', $before))
            ->orderByDesc('id')->limit(self::PAGE + 1)->get();
        $hasMore = $messages->count() > self::PAGE;

        return [
            'conversation' => WhatsAppPresenter::conversation($conversation),
            'messages' => $messages->take(self::PAGE)->reverse()->map(fn ($m) => WhatsAppPresenter::message($m))->values(),
            'has_more' => $hasMore,
        ];
    }
}
