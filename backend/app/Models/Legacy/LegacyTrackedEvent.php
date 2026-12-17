<?php

namespace App\Models\Legacy;

/** A CTA click stored by the P23 Africa website (data-track="key"). */
class LegacyTrackedEvent extends LegacyModel
{
    protected $table = 'legacy_tracked_events';
}
