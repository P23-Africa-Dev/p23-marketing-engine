<?php

namespace App\Http\Resources\Legacy;

use App\Models\Legacy\LegacyEvent;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;
use Illuminate\Support\Carbon;

/**
 * @mixin LegacyEvent
 */
class EventResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        $startsAt = $this->startsAt();

        return [
            'id' => $this->legacy_id,
            'title' => $this->title,
            'slug' => $this->slug,
            'subtitle' => $this->subtitle,
            'image_url' => $this->image_url,
            'link' => $this->link,
            'event_date' => $this->event_date?->toDateString(),
            'event_time' => $this->event_time ? substr((string) $this->event_time, 0, 5) : null,
            'starts_at' => $startsAt?->toIso8601String(),
            'is_past' => $startsAt?->isPast() ?? false,
            'venue' => $this->venue,
            'visibility' => $this->visibility,
            'display' => $this->display,
            'booking_fields' => $this->booking_fields ?: ['name', 'email'],
            'bookings_count' => $this->whenCounted('seats'),
            'feedback_count' => $this->whenCounted('feedback'),
            'reminder_24hr_sent_at' => $this->reminder_24hr_sent_at?->toIso8601String(),
            'reminder_15min_sent_at' => $this->reminder_15min_sent_at?->toIso8601String(),
            'created_at' => $this->legacy_created_at?->toIso8601String(),
            'updated_at' => $this->legacy_updated_at?->toIso8601String(),
            'synced_at' => $this->synced_at?->toIso8601String(),
            $this->mergeWhen($request->route('event') !== null, fn () => [
                'description' => $this->description,
                'translations' => (object) ($this->translations ?? []),
            ]),
        ];
    }

    private function startsAt(): ?Carbon
    {
        if (! $this->event_date) {
            return null;
        }

        $time = $this->event_time ? substr((string) $this->event_time, 0, 5) : '00:00';

        try {
            return Carbon::parse($this->event_date->toDateString().' '.$time, config('legacy.timezone', config('app.timezone')));
        } catch (\Throwable) {
            return $this->event_date->copy();
        }
    }
}
