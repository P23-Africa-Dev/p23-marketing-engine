<?php

namespace Tests\Feature\Settings;

use App\Jobs\RecalculateAfterSettingsChange;
use App\Models\Crm\CrmLead;
use App\Models\Settings\BusinessSetting;
use App\Models\Settings\BusinessSettingChange;
use App\Services\Analytics\WebSessionBuilder;
use App\Support\OrgContext;
use App\Support\Roles;
use App\Support\Settings\BusinessSettings;
use App\Support\Settings\SettingsRegistry;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Queue;
use Tests\Feature\Customers\CustomersTestCase;

class BusinessRuleSettingsTest extends CustomersTestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        OrgContext::set(OrgContext::workspace());
    }

    private function save(string $group, array $values, string $role = Roles::ADMIN)
    {
        return $this->as($this->user($role, ucfirst($role)))->putJson("/api/v1/settings/rules/{$group}", ['values' => $values]);
    }

    public function test_defaults_are_todays_config_values_and_every_field_has_a_hint(): void
    {
        $data = $this->as($this->user(Roles::STAFF))->getJson('/api/v1/settings/rules')->assertOk()->json('data');

        $this->assertFalse($data['canEdit']);
        $fields = collect($data['groups'])->flatMap(fn ($g) => $g['fields']);
        $this->assertCount(count(SettingsRegistry::fields()), $fields);
        foreach ($fields as $field) {
            $this->assertNotEmpty($field['hint']['what'], $field['key']);
            $this->assertNotEmpty($field['hint']['how'], $field['key']);
            $this->assertEquals($field['default'], $field['value'], $field['key']);
            $this->assertFalse($field['customised'], $field['key']);
        }
        $this->assertSame(80, $fields->firstWhere('key', 'reporting.hot_leads.flag_score')['value']);
        $this->assertSame(['NOEL*', 'BRN*'], $fields->firstWhere('key', 'analytics.engine_routes')['value']['membership']);
    }

    public function test_only_admins_change_rules(): void
    {
        $this->save('customer_health', ['customers.health.at_risk_below' => 70], Roles::SUPERVISOR)->assertForbidden();
        $this->save('customer_health', ['customers.health.at_risk_below' => 70], Roles::STAFF)->assertForbidden();
        $this->as($this->user(Roles::SUPERVISOR, 'Sam'))->getJson('/api/v1/settings/rules')->assertOk()->assertJsonPath('data.canEdit', false);
    }

    public function test_saving_overrides_config_logs_the_change_and_queues_the_recalculation(): void
    {
        Queue::fake();
        $before = (int) Cache::get('analytics:version', 0);

        $this->save('customer_health', ['customers.health.at_risk_below' => 70, 'customers.health.renewal_window_days' => 45])
            ->assertOk()->assertJsonPath('data.changed', 1)->assertJsonPath('message', '1 rule saved.');

        $this->assertSame(70, config('customers.health.at_risk_below'));
        $this->assertDatabaseHas('business_settings', ['key' => 'customers.health.at_risk_below']);
        $this->assertDatabaseMissing('business_settings', ['key' => 'customers.health.renewal_window_days']);
        $this->assertDatabaseHas('business_setting_changes', ['group' => 'customer_health', 'key' => 'customers.health.at_risk_below']);
        $this->assertGreaterThan($before, (int) Cache::get('analytics:version', 0));
        Queue::assertPushed(RecalculateAfterSettingsChange::class, fn ($job) => $job->task === 'customer_health');

        $changes = $this->getJson('/api/v1/settings/rules/changes?group=customer_health')->assertOk()->json('data');
        $this->assertSame('At risk below', $changes[0]['label']);
        $this->assertSame(65, $changes[0]['old']);
        $this->assertSame(70, $changes[0]['new']);
        $this->assertSame('Admin', $changes[0]['by']);
    }

    public function test_groups_without_stored_figures_queue_nothing_and_unchanged_saves_do_nothing(): void
    {
        Queue::fake();
        $this->save('dashboard', ['reporting.activity_limit' => 6])->assertOk();
        Queue::assertNothingPushed();

        $this->save('dashboard', ['reporting.activity_limit' => 6])->assertOk()->assertJsonPath('data.changed', 0);
        $this->assertSame(1, BusinessSettingChange::query()->count());
    }

    public function test_reset_restores_defaults_and_removes_stored_values(): void
    {
        Queue::fake();
        $this->save('intake', ['customers.intake.budget_routes.discovery_above' => 5000, 'customers.intake.notify_assignee' => false])->assertOk();
        $this->assertSame(5000, config('customers.intake.budget_routes.discovery_above'));

        $this->postJson('/api/v1/settings/rules/intake/reset')->assertOk()->assertJsonPath('message', 'Defaults restored.');
        $this->assertSame(2500, config('customers.intake.budget_routes.discovery_above'));
        $this->assertTrue(config('customers.intake.notify_assignee'));
        $this->assertSame(0, BusinessSetting::query()->count());
    }

    public function test_values_are_validated_per_field_and_across_fields(): void
    {
        $this->save('customer_health', ['customers.health.at_risk_below' => 0])->assertStatus(422)
            ->assertJsonValidationErrors(['customers.health.at_risk_below']);
        $this->save('hot_leads', ['reporting.hot_leads.temperatures' => ['Hot' => 50, 'Warm' => 60, 'Moderate' => 40]])->assertStatus(422)
            ->assertJsonValidationErrors(['reporting.hot_leads.temperatures']);
        $this->save('intake', ['customers.intake.budget_routes.consultation_from' => 9000])->assertStatus(422)
            ->assertJsonValidationErrors(['customers.intake.budget_routes.consultation_from']);
        $this->save('website_analytics', ['analytics.high_intent_routes' => ['Contact_Page', 'bad page!']])->assertStatus(422);
        $this->save('engines', ['customers.fx_to_usd' => ['USD' => 2, 'GBP' => 1.27]])->assertStatus(422)
            ->assertJsonValidationErrors(['customers.fx_to_usd']);
        $this->save('engines', ['nope' => 1])->assertStatus(422);
        $this->assertSame(0, BusinessSetting::query()->count());
    }

    public function test_hot_score_flags_leads_and_queue_job_rechecks_existing_ones(): void
    {
        Queue::fake();
        $lead = CrmLead::query()->create(['organization_id' => OrgContext::workspace()->id, 'name' => 'Acme', 'score' => 72, 'is_hot' => false]);

        $this->save('hot_leads', ['reporting.hot_leads.flag_score' => 70])->assertOk();
        Queue::assertPushed(RecalculateAfterSettingsChange::class, fn ($job) => $job->task === 'hot_flags');

        (new RecalculateAfterSettingsChange('hot_flags'))->handle();
        $this->assertTrue($lead->fresh()->is_hot);
        $this->assertSame('done', BusinessSettings::recalcStatus('hot_flags')['state']);
    }

    public function test_website_rules_feed_the_session_builder(): void
    {
        Queue::fake();
        $ua = 'Mozilla/5.0 (Windows NT 10.0) AcmeProbe/2';
        $this->assertFalse(WebSessionBuilder::isBotUserAgent('Mozilla/5.0 (Windows NT 10.0) Chrome/120'));
        $this->assertFalse(WebSessionBuilder::isBotUserAgent($ua));

        $this->save('website_analytics', [
            'analytics.extra_bot_keywords' => ['AcmeProbe'],
            'analytics.engine_routes' => ['b2b_market_entry' => ['Service_Page'], 'membership' => ['NOEL*'], 'paid_programmes' => []],
        ])->assertOk();

        $this->assertTrue(WebSessionBuilder::isBotUserAgent($ua));
        $this->assertSame('/^(NOEL.*)$/', config('analytics.engine_routes.membership'));
        $this->assertSame(0, preg_match(config('analytics.engine_routes.paid_programmes'), 'Founders_Playbook_Page'));
        Queue::assertPushed(RecalculateAfterSettingsChange::class, fn ($job) => $job->task === 'analytics_sessions');
    }

    public function test_platform_hosts_write_into_each_platform_and_monthly_limits_live_on_the_organisation(): void
    {
        Queue::fake();
        $hosts = BusinessSettings::value('analytics.platform_hosts');
        $hosts['instagram'][] = 'ig.me';
        $this->save('traffic_sources', ['analytics.platform_hosts' => $hosts])->assertOk();
        $this->assertContains('ig.me', config('analytics.platforms.instagram.hosts'));
        $this->assertSame('Instagram', config('analytics.platforms.instagram.label'));

        $this->save('outreach_limits', ['sales_engine.limits.searches_per_month' => 750])->assertOk();
        $this->assertSame(750, OrgContext::workspace()->fresh()->search_limit_monthly);
        $this->assertSame(750, BusinessSettings::value('sales_engine.limits.searches_per_month'));
    }

    public function test_a_queue_worker_picks_up_a_save_made_elsewhere(): void
    {
        BusinessSetting::query()->create(['key' => 'whatsapp.greeting.daily_cap', 'value' => 50]);
        $this->assertSame(200, (int) config('whatsapp.greeting.daily_cap'));

        BusinessSettings::bump(BusinessSettings::VERSION_KEY);
        BusinessSettings::refresh();
        $this->assertSame(50, config('whatsapp.greeting.daily_cap'));

        BusinessSetting::query()->delete();
        BusinessSettings::bump(BusinessSettings::VERSION_KEY);
        BusinessSettings::refresh();
        $this->assertSame(200, (int) config('whatsapp.greeting.daily_cap'));
    }

    public function test_version_bumps_work_on_the_database_cache_store(): void
    {
        config(['cache.default' => 'database']);
        BusinessSettings::bump('settings-test:version');
        BusinessSettings::bump('settings-test:version');
        $this->assertSame(2, (int) Cache::get('settings-test:version'));
    }
}
