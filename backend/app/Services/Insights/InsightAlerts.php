<?php

namespace App\Services\Insights;

use App\Enums\NotificationCategory;
use App\Enums\NotificationPriority;
use App\Models\Insights\InsightAnomaly;
use App\Services\Notification\NotificationService;
use App\Support\OrgContext;
use App\Support\Roles;
use Carbon\CarbonImmutable;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

/**
 * The bell notifications Insights raises:
 *
 * - "What changed": once a day, the anomalies found for the day before, to
 *   admins and supervisors (one notification, biggest change first).
 * - Speed to lead: a lead past the response-time target with no response,
 *   once per lead, to its owner (admins and supervisors when unassigned).
 */
class InsightAlerts
{
    public function __construct(
        private readonly AnomalyDetector $detector,
        private readonly SpeedToLead $speed,
        private readonly NotificationService $notifications,
    ) {}

    /** @return Collection<int, InsightAnomaly> the anomalies found */
    public function detectAndNotify(CarbonImmutable $day): Collection
    {
        $org = OrgContext::workspace();
        $found = $this->detector->detect($org->id, $day);
        // Forms and late answers are judged for an earlier day (AnomalyDetector).
        $earliest = $day->subDays(max(AnomalyDetector::formLagDays(), AnomalyDetector::lateLagDays()));
        $pending = InsightAnomaly::query()->where('organization_id', $org->id)
            ->where('day', '>=', $earliest->toDateString())->where('day', '<=', $day->toDateString())->whereNull('notified_at')
            ->get()->sortByDesc(fn (InsightAnomaly $a) => abs($a->score))->values();

        if ($pending->isNotEmpty() && config('insights.enabled')) {
            $top = $pending->first();
            $more = $pending->count() - 1;
            $this->notifications->notifyCompanyRoles($org->id, [Roles::ADMIN, Roles::SUPERVISOR], [
                'type' => 'insights.anomaly',
                'category' => NotificationCategory::SYSTEM->value,
                'priority' => abs($top->score) >= 2 * (float) config('insights.anomaly.threshold') ? NotificationPriority::HIGH->value : NotificationPriority::NORMAL->value,
                'title' => $pending->count() === 1 ? 'Something changed: '.$top->label : $pending->count().' things changed'.($pending->pluck('day')->unique()->count() === 1 ? ' on '.$top->dayDate()->format('j M') : ''),
                'message' => $top->summary().($more > 0 ? " And {$more} more." : ''),
                'action_url' => '/insights',
                'reference_type' => 'insight_anomaly',
                'reference_id' => $top->id,
            ]);
            InsightAnomaly::query()->whereIn('id', $pending->pluck('id'))->update(['notified_at' => now()]);
        }

        return $found;
    }

    /** @return int leads alerted */
    public function speedToLead(?CarbonImmutable $now = null): int
    {
        if (! config('insights.enabled')) {
            return 0;
        }
        $org = OrgContext::workspace();
        $already = DB::table('insight_sla_alerts')->pluck('crm_lead_id')->flip();
        $overdue = $this->speed->overdue($org->id, $now, (bool) config('insights.speed_to_lead.alert_hot_only'), lookbackDays: 7)
            ->reject(fn ($row) => $already->has($row['lead']->id));

        foreach ($overdue as $row) {
            $lead = $row['lead'];
            $hours = (int) floor($row['waitingHours']);
            $payload = [
                'type' => 'insights.speed_to_lead',
                'category' => NotificationCategory::LEAD->value,
                'priority' => $lead->is_hot ? NotificationPriority::HIGH->value : NotificationPriority::NORMAL->value,
                'title' => ($lead->is_hot ? 'Hot lead' : 'Lead').' waiting '.$hours.' hours: '.$lead->name,
                'message' => ($lead->company_name ? "{$lead->name} ({$lead->company_name})" : $lead->name)
                    .' has had no call, email or WhatsApp yet. The response target is '.config('insights.speed_to_lead.sla_hours').' hours.',
                'action_url' => '/crm/leads?leadId='.$lead->id,
                'reference_type' => 'crm_lead',
                'reference_id' => $lead->id,
            ];
            if ($lead->assigned_to_user_id) {
                $this->notifications->notifyUser((int) $lead->assigned_to_user_id, $payload);
            } else {
                $this->notifications->notifyCompanyRoles($org->id, [Roles::ADMIN, Roles::SUPERVISOR], $payload);
            }
            DB::table('insight_sla_alerts')->insert([
                'crm_lead_id' => $lead->id,
                'notified_user_id' => $lead->assigned_to_user_id,
                'alerted_at' => now(), 'created_at' => now(), 'updated_at' => now(),
            ]);
        }

        return $overdue->count();
    }
}
