<?php

namespace App\Legacy\Exceptions;

use Illuminate\Http\JsonResponse;
use RuntimeException;
use Throwable;

/**
 * The old site could not be reached or rejected a bridge call.
 * Rendered as JSON for the frontend (status 502/503, or the old site's 4xx).
 */
class BridgeException extends RuntimeException
{
    /**
     * @param  array<string, mixed>  $errors  validation errors from the old site, if any
     */
    public function __construct(
        string $message,
        private readonly int $status = 502,
        private readonly array $errors = [],
        ?Throwable $previous = null,
    ) {
        parent::__construct($message, $status, $previous);
    }

    public function status(): int
    {
        return $this->status;
    }

    public function render(): JsonResponse
    {
        return response()->json(array_filter([
            'message' => $this->getMessage(),
            'code' => 'legacy_bridge_error',
            'errors' => $this->errors ?: null,
        ]), $this->status);
    }
}
