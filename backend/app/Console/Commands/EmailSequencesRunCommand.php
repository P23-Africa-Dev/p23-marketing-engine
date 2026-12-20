<?php

namespace App\Console\Commands;

use App\Services\EmailAutomation\EmailSequenceRunner;
use Illuminate\Console\Command;

class EmailSequencesRunCommand extends Command
{
    protected $signature = 'email-sequences:run';

    protected $description = 'Enrol trigger matches and send the Email Automation sequence emails that are due';

    public function handle(EmailSequenceRunner $runner): int
    {
        $c = $runner->run();
        $this->info("Enrolled {$c['enrolled']}, sent {$c['sent']}, held {$c['deferred']}, stopped {$c['exited']}, failed {$c['failed']}.");

        return self::SUCCESS;
    }
}
