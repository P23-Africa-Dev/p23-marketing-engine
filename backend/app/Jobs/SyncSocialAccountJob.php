<?php

namespace App\Jobs;

use App\Models\Social\SocialAccount;
use App\Services\SocialAccounts\SocialAccountService;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldBeUnique;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Bus\Dispatchable;
use Illuminate\Queue\InteractsWithQueue;
use Illuminate\Queue\SerializesModels;

/** Pull one connected account's figures for the last $days days. */
class SyncSocialAccountJob implements ShouldBeUnique, ShouldQueue
{
    use Dispatchable, InteractsWithQueue, Queueable, SerializesModels;

    public int $tries = 1;

    public int $timeout = 600;

    public int $uniqueFor = 900;

    public function __construct(public int $accountId, public int $days)
    {
        $this->onQueue('social');
        $this->afterCommit();
    }

    public function uniqueId(): string
    {
        return (string) $this->accountId;
    }

    public function handle(SocialAccountService $service): void
    {
        if ($account = SocialAccount::find($this->accountId)) {
            $service->sync($account, $this->days);
        }
    }
}
