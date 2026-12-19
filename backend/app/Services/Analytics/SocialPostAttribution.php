<?php

namespace App\Services\Analytics;

use App\Models\Social\SocialPost;
use App\Services\Analytics\AnalyticsData as D;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Collection;

/**
 * Which website visits and leads a post brought, for all six platforms.
 *
 * Facts only: a visit is credited to a post when the visit's tracked link
 * matches the link in the post — same platform, same utm_campaign, and the
 * same utm_content when the post's link has one. Without a utm_content, a
 * campaign tag is credited only when no other post on that platform uses it.
 * Nothing is inferred from timing.
 */
class SocialPostAttribution
{
    /** Platforms whose posts can't carry a link (the bio link is credited to the account instead). */
    public const NO_POST_LINKS = ['instagram', 'tiktok'];

    public function __construct(private readonly D $data) {}

    /**
     * @param  Collection<int, SocialPost>  $posts  posts of one platform
     * @param  Builder  $sessions  that platform's website sessions in the period
     * @param  Collection<int, object>  $visitLeads  that platform's leads matched to a visit
     * @return array<int, array{status: string, visits: int, leads: int, pipeline: float, label: string}> by post id
     */
    public function forPosts(string $platform, Collection $posts, Builder $sessions, Collection $visitLeads): array
    {
        $campaignUse = SocialPost::query()
            ->whereHas('account', fn ($q) => $q->where('platform', $platform)->where('tracked', true))
            ->whereNotNull('utm_campaign')->whereNull('utm_content')
            ->selectRaw('LOWER(utm_campaign) AS c, COUNT(*) AS n')->groupBy('c')->pluck('n', 'c');

        $out = [];
        foreach ($posts as $post) {
            $out[$post->id] = $this->one($platform, $post, $sessions, $visitLeads, $campaignUse);
        }

        return $out;
    }

    /**
     * Tagged visits from a no-link platform (bio links, stories), credited to the account.
     *
     * @return array{visits: int, leads: int, pipeline: float}
     */
    public function taggedVisits(Builder $sessions, Collection $visitLeads): array
    {
        $tagged = (clone $sessions)->whereRaw("NULLIF(utm_campaign, '') IS NOT NULL");
        $leads = $visitLeads->filter(fn ($l) => ($l->visit['utm_campaign'] ?? null) !== null && ($l->visit['utm_campaign'] ?? '') !== '');

        return ['visits' => $tagged->count(), 'leads' => $leads->count(), 'pipeline' => $this->data->pipeline($leads)];
    }

    /** @return array{status: string, visits: int, leads: int, pipeline: float, label: string} */
    private function one(string $platform, SocialPost $post, Builder $sessions, Collection $visitLeads, Collection $campaignUse): array
    {
        $none = fn (string $status, string $label) => ['status' => $status, 'visits' => 0, 'leads' => 0, 'pipeline' => 0.0, 'label' => $label];

        if (in_array($platform, self::NO_POST_LINKS, true)) {
            return $none('no_post_links', 'Posts can\'t carry links here: tag your bio link instead');
        }
        if (! $post->utm_campaign) {
            return $none('untagged', $post->link_url
                ? 'No tracked link: visits can\'t be credited to this post'
                : 'No link in this post');
        }
        if (! $post->utm_content && (int) ($campaignUse[strtolower($post->utm_campaign)] ?? 0) > 1) {
            return $none('shared', 'Tracked link shared by several posts: add utm_content to credit each one');
        }

        $campaign = strtolower($post->utm_campaign);
        $content = $post->utm_content ? strtolower($post->utm_content) : null;
        $visits = (clone $sessions)->whereRaw('LOWER(utm_campaign) = ?', [$campaign])
            ->when($content, fn ($q) => $q->whereRaw('LOWER(utm_content) = ?', [$content]))->count();
        $leads = $visitLeads->filter(fn ($l) => strtolower((string) ($l->visit['utm_campaign'] ?? '')) === $campaign
            && ($content === null || strtolower((string) ($l->visit['utm_content'] ?? '')) === $content));
        $pipeline = $this->data->pipeline($leads);

        return [
            'status' => 'tracked',
            'visits' => $visits,
            'leads' => $leads->count(),
            'pipeline' => $pipeline,
            'label' => D::num($visits).' '.($visits === 1 ? 'visit' : 'visits').' · '.D::num($leads->count()).' '.($leads->count() === 1 ? 'lead' : 'leads')
                .($pipeline > 0 ? ' · '.D::gbp($pipeline).' stated budget' : ''),
        ];
    }
}
