<?php

namespace App\Console\Commands;

use App\Jobs\SyncSocialAccountJob;
use App\Models\Social\SocialAccount;
use App\Services\SocialAccounts\SocialAccountService;
use Illuminate\Console\Command;

class SocialAccountsSyncCommand extends Command
{
    protected $signature = 'social-accounts:sync {--days= : Days to fetch (default: config social_accounts.daily_days)} {--now : Run here instead of queueing} {--due : Only accounts whose sync interval has passed (the hourly schedule)}';

    protected $description = 'Sync figures from P23\'s connected social accounts';

    public function handle(SocialAccountService $service): int
    {
        $days = (int) ($this->option('days') ?: config('social_accounts.daily_days'));
        $accounts = SocialAccount::where('status', '!=', SocialAccount::RECONNECT)->get()
            ->when($this->option('due'), fn ($all) => $all->filter(fn (SocialAccount $a) => $a->syncDue())->values());

        foreach ($accounts as $account) {
            if ($this->option('now')) {
                $account = $service->sync($account, $days);
                $this->line("{$account->platform} {$account->name}: {$account->status}".($account->last_error ? " — {$account->last_error}" : ''));
            } else {
                SyncSocialAccountJob::dispatch($account->id, $days);
            }
        }

        $this->info(count($accounts).' account(s) '.($this->option('now') ? 'synced' : 'queued').'.');

        return self::SUCCESS;
    }
}
