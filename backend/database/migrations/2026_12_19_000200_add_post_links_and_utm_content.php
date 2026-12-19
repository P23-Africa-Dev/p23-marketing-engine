<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;

/**
 * Post → website visit attribution, facts only: a post is credited with a
 * visit when the visit's tracked link (utm_campaign, and utm_content when
 * set) matches the link in that post.
 *
 *  - web_sessions.utm_content: filled from each session's entry URL (backfilled here).
 *  - social_posts.link_url / utm_campaign / utm_content: the post's outbound link and its tags.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('web_sessions', function (Blueprint $t) {
            $t->string('utm_content')->nullable()->after('utm_campaign');
        });
        Schema::table('social_posts', function (Blueprint $t) {
            $t->string('link_url', 1000)->nullable()->after('url');
            $t->string('utm_campaign')->nullable()->after('link_url');
            $t->string('utm_content')->nullable()->after('utm_campaign');
            $t->index('utm_campaign');
        });

        DB::table('web_sessions')->whereNotNull('entry_url')->where('entry_url', 'like', '%utm_content=%')
            ->select(['id', 'entry_url'])->orderBy('id')
            ->chunkById(1000, function ($rows) {
                foreach ($rows as $r) {
                    parse_str((string) parse_url((string) $r->entry_url, PHP_URL_QUERY), $q);
                    $v = trim((string) ($q['utm_content'] ?? ''));
                    if ($v !== '') {
                        DB::table('web_sessions')->where('id', $r->id)->update(['utm_content' => Str::limit($v, 180, '')]);
                    }
                }
            });
    }

    public function down(): void
    {
        Schema::table('social_posts', function (Blueprint $t) {
            $t->dropIndex(['utm_campaign']);
            $t->dropColumn(['link_url', 'utm_campaign', 'utm_content']);
        });
        Schema::table('web_sessions', function (Blueprint $t) {
            $t->dropColumn('utm_content');
        });
    }
};
